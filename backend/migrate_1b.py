"""Reversible Phase 1B migration runner."""
import sys
from sqlalchemy import text
from database import Base, engine
import models  # noqa: F401
from rbac_engine import ensure_rbac_seeds
from database import SessionLocal

PHASE1B_TABLES_REVERSED = [
    "correction_requests",
    "notifications",
    "employee_change_events",
    "field_policies",
    "role_permissions",
    "permissions",
    "roles",
]


def upgrade() -> None:
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        ensure_rbac_seeds(db)


def downgrade() -> None:
    with engine.begin() as conn:
        for tbl in PHASE1B_TABLES_REVERSED:
            conn.execute(text(f"DROP TABLE IF EXISTS {tbl}"))


if __name__ == "__main__":
    cmd = sys.argv[1].strip().lower() if len(sys.argv) > 1 else "up"
    if cmd == "up":
        upgrade()
        print("Migration 002 UP applied and RBAC seeded.")
    elif cmd == "down":
        downgrade()
        print("Migration 002 DOWN rolled back.")
    else:
        print("Usage: python migrate_1b.py [up|down]")
        sys.exit(1)
