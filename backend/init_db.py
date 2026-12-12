import os

# Avoid running startup init twice when importing ensure_admin_user from main
os.environ.setdefault("RUN_DB_INIT_ON_STARTUP", "false")

from database import Base, engine  # noqa: E402
import models  # noqa: E402, F401
from main import ensure_admin_user  # noqa: E402


def main() -> None:
    print("Initializing HumaveliOS database schema...")
    Base.metadata.create_all(bind=engine)
    ensure_admin_user()
    print("HumaveliOS database initialized successfully.")


if __name__ == "__main__":
    main()
