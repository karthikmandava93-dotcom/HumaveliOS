import os

from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker


# ============================================================
# LOAD ENVIRONMENT VARIABLES
# ============================================================

load_dotenv()


# ============================================================
# DATABASE URL
# ============================================================

DATABASE_URL = os.getenv("DATABASE_URL")

if not DATABASE_URL:
    raise RuntimeError(
        "DATABASE_URL is not set in the backend .env file"
    )


# ============================================================
# FIX OLD POSTGRES URL FORMAT IF NEEDED
# ============================================================

if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace(
        "postgres://",
        "postgresql+psycopg2://",
        1
    )

elif DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = DATABASE_URL.replace(
        "postgresql://",
        "postgresql+psycopg2://",
        1
    )


# ============================================================
# DATABASE ENGINE
# ============================================================

def _bounded_int(name, default, minimum, maximum):
    value = int(os.getenv(name, str(default)))
    if not minimum <= value <= maximum:
        raise ValueError(f"{name} must be between {minimum} and {maximum}")
    return value


# Conservative defaults; size to the database connection budget across workers.
if DATABASE_URL.startswith("postgresql"):
    engine = create_engine(
        DATABASE_URL,
        pool_pre_ping=True,
        pool_size=_bounded_int("DB_POOL_SIZE", 5, 1, 30),
        max_overflow=_bounded_int("DB_MAX_OVERFLOW", 5, 0, 30),
        pool_timeout=_bounded_int("DB_POOL_TIMEOUT", 30, 1, 120),
        pool_recycle=_bounded_int("DB_POOL_RECYCLE", 1800, 60, 7200),
    )
else:
    # Keep existing SQLite behavior; production pragmas are a separate review.
    engine = create_engine(DATABASE_URL, pool_pre_ping=True)


# ============================================================
# SESSION
# ============================================================

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine,
)


# ============================================================
# SQLALCHEMY BASE
# ============================================================

Base = declarative_base()


# ============================================================
# DATABASE DEPENDENCY
# ============================================================

def get_db():
    db = SessionLocal()

    try:
        yield db
    finally:
        db.close()