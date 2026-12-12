"""Read-only schema preflight for an explicitly selected, approved database.

Never import main.py here: application startup creates tables and seeds roles.
This tool inspects schema metadata only; it does not read HR rows or print URLs.
"""
import json
import os
import sys

LEGACY_TABLES = {
    "employees", "employee_lifecycle", "candidates", "users", "user_employee_links",
    "audit_logs", "performance_goals", "onboarding_plans", "onboarding_tasks",
    "password_reset_tokens", "people_friction_actions", "demo_requests",
}


def inspect_release_schema(connection, metadata, additive_columns, indexes):
    from sqlalchemy import inspect
    schema = inspect(connection)
    present = set(schema.get_table_names())
    expected = {table.name: table for table in metadata.sorted_tables}
    missing_legacy = sorted(LEGACY_TABLES - present)
    new_tables = sorted(set(expected) - present - LEGACY_TABLES)
    allowed_columns = {(table, col) for table, col, _ in additive_columns}
    pending_columns = []
    unexpected_columns = []
    pending_indexes = []
    conflicting_indexes = []
    for name in sorted(set(expected) & present):
        actual = {col["name"] for col in schema.get_columns(name)}
        for col in sorted(set(expected[name].columns.keys()) - actual):
            target = pending_columns if (name, col) in allowed_columns else unexpected_columns
            target.append(f"{name}.{col}")
    for name, table, columns in indexes:
        if table not in present:
            pending_indexes.append(name)
            continue
        existing = next((idx for idx in schema.get_indexes(table) if idx["name"] == name), None)
        if existing is None:
            pending_indexes.append(name)
        elif tuple(existing["column_names"]) != tuple(columns):
            conflicting_indexes.append(name)
    blocked = bool(missing_legacy or unexpected_columns or conflicting_indexes)
    pending = bool(new_tables or pending_columns or pending_indexes)
    return {
        "status": "blocked" if blocked else "migration_required" if pending else "schema_columns_and_named_indexes_ready",
        "missing_legacy_tables": missing_legacy,
        "new_tables_required": new_tables,
        "additive_columns_required": pending_columns,
        "unexpected_missing_columns": unexpected_columns,
        "performance_indexes_required": pending_indexes,
        "conflicting_indexes": conflicting_indexes,
        "limitations": "Metadata only. Does not verify types, constraints, row counts, privileges, backups, application behavior or release approval.",
    }


def main():
    # No fallback to DATABASE_URL or .env: explicit target is mandatory.
    url = os.environ.get("HUMAVELIOS_PREFLIGHT_DATABASE_URL")
    if not url:
        print("STOP: set HUMAVELIOS_PREFLIGHT_DATABASE_URL to an approved PostgreSQL target using a read-only account.")
        return 2
    try:
        from sqlalchemy.engine import make_url
        if make_url(url).get_backend_name() != "postgresql":
            print("STOP: CLI preflight supports PostgreSQL only.")
            return 2
        os.environ["DATABASE_URL"] = url
        from database import Base, engine
        import models  # noqa: F401
        from migrate import PHASE1_COLUMNS
        from migrate_performance import INDEXES
        with engine.connect() as connection:
            with connection.begin():
                connection.exec_driver_sql("SET TRANSACTION READ ONLY")
                result = inspect_release_schema(connection, Base.metadata, PHASE1_COLUMNS, INDEXES)
        engine.dispose()
        print(json.dumps(result, indent=2))
        return 2 if result["status"] == "blocked" else 1 if result["status"] == "migration_required" else 0
    except Exception as exc:
        # Do not print exception details; drivers can include connection identifiers.
        print(f"STOP: preflight failed ({type(exc).__name__}). Check connectivity and read-only permissions privately.")
        return 2


if __name__ == "__main__":
    sys.exit(main())
