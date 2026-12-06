"""Reversible Phase 1 schema migration runner supporting PostgreSQL and SQLite."""
import sys
from sqlalchemy import inspect, text

from database import Base, engine
import models  # noqa: F401

PHASE1_COLUMNS: list[tuple[str, str, str]] = [
    ("users", "token_version", "INTEGER NOT NULL DEFAULT 1"),
    ("users", "deleted_at", "TIMESTAMP NULL"),
    ("employees", "deleted_at", "TIMESTAMP NULL"),
    ("candidates", "deleted_at", "TIMESTAMP NULL"),
    ("performance_goals", "deleted_at", "TIMESTAMP NULL"),
    ("audit_logs", "actor_role", "VARCHAR(50) NULL"),
    ("audit_logs", "before_data", "TEXT NULL"),
    ("audit_logs", "after_data", "TEXT NULL"),
    ("audit_logs", "ip_address", "VARCHAR(64) NULL"),
    ("audit_logs", "user_agent", "VARCHAR(255) NULL"),
    ("audit_logs", "result", "VARCHAR(20) NOT NULL DEFAULT 'allowed'"),
]

PHASE1_INDEXES: list[tuple[str, str, str]] = [
    ("ix_users_deleted_at", "users", "deleted_at"),
    ("ix_employees_deleted_at", "employees", "deleted_at"),
    ("ix_candidates_deleted_at", "candidates", "deleted_at"),
    ("ix_performance_goals_deleted_at", "performance_goals", "deleted_at"),
    ("ix_audit_logs_actor_role", "audit_logs", "actor_role"),
    ("ix_audit_logs_result", "audit_logs", "result"),
]


def upgrade() -> None:
    Base.metadata.create_all(bind=engine)
    inspector = inspect(engine)
    with engine.begin() as conn:
        for table, column, ddl in PHASE1_COLUMNS:
            if not inspector.has_table(table):
                continue
            existing_cols = {c["name"] for c in inspector.get_columns(table)}
            if column not in existing_cols:
                conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}"))
        for idx_name, table, column in PHASE1_INDEXES:
            if not inspector.has_table(table):
                continue
            existing_idxs = {i["name"] for i in inspector.get_indexes(table)}
            if idx_name not in existing_idxs:
                conn.execute(text(f"CREATE INDEX IF NOT EXISTS {idx_name} ON {table} ({column})"))


def downgrade() -> None:
    inspector = inspect(engine)
    with engine.begin() as conn:
        for idx_name, table, _ in reversed(PHASE1_INDEXES):
            if inspector.has_table(table):
                conn.execute(text(f"DROP INDEX IF EXISTS {idx_name}"))
        for table, column, _ in reversed(PHASE1_COLUMNS):
            if not inspector.has_table(table):
                continue
            existing_cols = {c["name"] for c in inspector.get_columns(table)}
            if column in existing_cols:
                conn.execute(text(f"ALTER TABLE {table} DROP COLUMN {column}"))
        if inspector.has_table("user_sessions"):
            conn.execute(text("DROP TABLE user_sessions"))


if __name__ == "__main__":
    action = sys.argv[1].strip().lower() if len(sys.argv) > 1 else "up"
    if action == "up":
        upgrade()
        print("Migration 001 UP applied successfully.")
    elif action == "down":
        downgrade()
        print("Migration 001 DOWN rolled back successfully.")
    else:
        print("Usage: python migrate.py [up|down]")
        sys.exit(1)
