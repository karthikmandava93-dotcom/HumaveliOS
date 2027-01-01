"""Consistent, short-lived evidence read transactions.

PostgreSQL uses MVCC repeatable-read, read-only transactions without taking the
global payroll/performance writer advisory locks. SQLite's legacy driver does
not begin a transaction on SELECT, so explicitly BEGIN before the first read.
The request's dependency closes/rolls back the transaction after response data
has been materialized. No production records or permission grants are changed.
"""
from sqlalchemy import text
from fastapi import HTTPException


def begin_consistent_read(db):
    if db.in_transaction():
        raise RuntimeError("Evidence snapshot must start before any database access")
    dialect = db.get_bind().dialect.name
    if dialect == "postgresql":
        db.execute(text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY"))
    elif dialect == "sqlite":
        db.execute(text("BEGIN"))
    else:
        raise HTTPException(503, "Consistent evidence reads unavailable")
