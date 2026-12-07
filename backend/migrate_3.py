"""Reversible Phase 3 migration runner."""
import sys
from sqlalchemy import text
from database import Base, engine
import models  # noqa: F401


def upgrade() -> None:
    Base.metadata.create_all(bind=engine)


def downgrade() -> None:
    with engine.begin() as conn:
        conn.execute(text("DROP TABLE IF EXISTS friction_signals"))


if __name__ == "__main__":
    cmd = sys.argv[1].strip().lower() if len(sys.argv) > 1 else "up"
    if cmd == "up":
        upgrade()
        print("Migration 003 UP applied.")
    elif cmd == "down":
        downgrade()
        print("Migration 003 DOWN rolled back.")
    else:
        print("Usage: python migrate_3.py [up|down]")
        sys.exit(1)
