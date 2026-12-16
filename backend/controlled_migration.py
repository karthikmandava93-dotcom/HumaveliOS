"""Explicit additive schema migration; dry-run by default, no application startup."""
import argparse
import json
import os
import sys

from sqlalchemy import create_engine, inspect
from sqlalchemy.engine import make_url

from release_preflight import inspect_release_schema


def reconcile(conn, metadata, additive_columns, indexes, *, apply=False):
    before = inspect_release_schema(conn, metadata, additive_columns, indexes)
    if before["status"] == "blocked":
        raise RuntimeError("Schema preflight blocked")
    if not apply:
        return before
    metadata.create_all(bind=conn)
    for table, column, ddl in additive_columns:
        if column not in {c["name"] for c in inspect(conn).get_columns(table)}:
            conn.exec_driver_sql(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}")
    for name, table, columns in indexes:
        conn.exec_driver_sql(f"CREATE INDEX IF NOT EXISTS {name} ON {table} ({', '.join(columns)})")
    after = inspect_release_schema(conn, metadata, additive_columns, indexes)
    if after["status"] != "schema_columns_and_named_indexes_ready":
        raise RuntimeError("Post-migration schema check failed")
    return after


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--confirm-target", default="")
    args = parser.parse_args(argv)
    url = os.getenv("HUMAVELIOS_MIGRATION_DATABASE_URL")
    if not url:
        print("STOP: explicit migration database URL required.")
        return 2
    try:
        target = make_url(url)
        if target.get_backend_name() != "postgresql" or not target.host or not target.database:
            raise ValueError("PostgreSQL target required")
        # Require exact endpoint/database and explicit approval. No fallback to app credentials.
        if args.apply and args.confirm_target != f"{target.host}/{target.database}":
            print("STOP: exact endpoint/database confirmation required.")
            return 2
        os.environ["DATABASE_URL"] = url
        from database import Base
        import models  # noqa: F401
        from migrate import PHASE1_COLUMNS
        from migrate_performance import INDEXES
        engine = create_engine(url)
        try:
            with engine.begin() as conn:
                if args.apply:
                    conn.exec_driver_sql("SET LOCAL lock_timeout = '5s'")
                    conn.exec_driver_sql("SET LOCAL statement_timeout = '120s'")
                    conn.exec_driver_sql("SELECT pg_advisory_xact_lock(7120302)")
                else:
                    conn.exec_driver_sql("SET TRANSACTION READ ONLY")
                result = reconcile(conn, Base.metadata, PHASE1_COLUMNS, INDEXES, apply=args.apply)
            print(json.dumps({"mode": "apply" if args.apply else "dry-run", **result}, indent=2))
            return 0 if result["status"] == "schema_columns_and_named_indexes_ready" else 1
        finally:
            engine.dispose()
    except Exception as exc:
        print(f"STOP: migration did not complete ({type(exc).__name__}). No connection details printed.")
        return 2


if __name__ == "__main__":
    sys.exit(main())
