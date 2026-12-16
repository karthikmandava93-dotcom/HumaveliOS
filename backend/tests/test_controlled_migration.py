from sqlalchemy import Column, Integer, MetaData, Table, create_engine, inspect
import os
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from controlled_migration import main, reconcile
from release_preflight import LEGACY_TABLES


def test_requires_explicit_target(monkeypatch):
    monkeypatch.delenv("HUMAVELIOS_MIGRATION_DATABASE_URL", raising=False)
    assert main([]) == 2
    monkeypatch.setenv("HUMAVELIOS_MIGRATION_DATABASE_URL", "postgresql://user:secret@invalid.example/test")
    assert main(["--apply"]) == 2


def test_dry_run_and_additive_idempotence():
    engine = create_engine("sqlite://")
    old = MetaData()
    for name in sorted(LEGACY_TABLES):
        Table(name, old, Column("id", Integer, primary_key=True))
    expected = MetaData()
    for name in sorted(LEGACY_TABLES | {"new_module"}):
        Table(name, expected, Column("id", Integer, primary_key=True))
    with engine.begin() as conn:
        old.create_all(conn)
        conn.exec_driver_sql("INSERT INTO employees (id) VALUES (1)")
        assert reconcile(conn, expected, [], [])["new_tables_required"] == ["new_module"]
        assert not inspect(conn).has_table("new_module")
        for _ in range(2):
            assert reconcile(conn, expected, [], [], apply=True)["status"] == "schema_columns_and_named_indexes_ready"
        assert conn.exec_driver_sql("SELECT count(*) FROM employees").scalar() == 1
