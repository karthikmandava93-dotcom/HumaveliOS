"""Synthetic concurrent snapshot test: independent writer cannot split evidence."""
from pathlib import Path
import sys
import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))


def test_sqlite_repeatable_evidence_snapshot(tmp_path):
    from read_snapshot import begin_consistent_read
    engine=create_engine("sqlite:///"+str(tmp_path/"snapshot.db"))
    with engine.connect() as conn:
        conn.execute(text("PRAGMA journal_mode=WAL"))
        conn.execute(text("CREATE TABLE evidence (id INTEGER PRIMARY KEY, amount INTEGER)"))
        conn.execute(text("INSERT INTO evidence VALUES (1,100)"))
        conn.commit()
    with Session(engine) as reader:
        begin_consistent_read(reader)
        assert reader.execute(text("SELECT amount FROM evidence WHERE id=1")).scalar()==100
        with engine.begin() as writer:
            writer.execute(text("UPDATE evidence SET amount=200 WHERE id=1"))
            writer.execute(text("INSERT INTO evidence VALUES (2,300)"))
        assert reader.execute(text("SELECT SUM(amount) FROM evidence")).scalar()==100
        with pytest.raises(RuntimeError):begin_consistent_read(reader)
    with Session(engine) as reader:
        begin_consistent_read(reader)
        assert reader.execute(text("SELECT SUM(amount) FROM evidence")).scalar()==500
    engine.dispose()


def test_postgres_transaction_contract():
    from read_snapshot import begin_consistent_read
    from types import SimpleNamespace
    class RecordingSession:
        def __init__(self):self.commands=[]
        def in_transaction(self):return False
        def get_bind(self):return SimpleNamespace(dialect=SimpleNamespace(name="postgresql"))
        def execute(self,statement):self.commands.append(str(statement))
    db=RecordingSession()
    begin_consistent_read(db)
    assert db.commands==["SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY"]


def test_postgres_repeatable_read_only_on_disposable_ci():
    import os
    from sqlalchemy.engine import make_url
    from sqlalchemy.exc import DBAPIError
    from read_snapshot import begin_consistent_read
    url=os.getenv("HUMAVELIOS_SNAPSHOT_TEST_URL")
    if not url:
        pytest.skip("Dedicated disposable PostgreSQL CI database only")
    parsed=make_url(url)
    assert parsed.drivername=="postgresql+psycopg2"
    assert parsed.host=="127.0.0.1" and parsed.port==5432
    assert parsed.database=="humavelios_operations_test" and parsed.username=="migration_test"
    assert not parsed.query
    engine=create_engine(url)
    with engine.begin() as conn:
        conn.execute(text("CREATE TABLE synthetic_evidence_snapshot_test (id INTEGER PRIMARY KEY, amount INTEGER)"))
        conn.execute(text("INSERT INTO synthetic_evidence_snapshot_test VALUES (1,100)"))
    try:
        with Session(engine) as reader:
            begin_consistent_read(reader)
            assert reader.execute(text("SHOW transaction_isolation")).scalar()=="repeatable read"
            assert reader.execute(text("SHOW transaction_read_only")).scalar()=="on"
            assert reader.execute(text("SELECT SUM(amount) FROM synthetic_evidence_snapshot_test")).scalar()==100
            with engine.begin() as writer:
                writer.execute(text("UPDATE synthetic_evidence_snapshot_test SET amount=200 WHERE id=1"))
                writer.execute(text("INSERT INTO synthetic_evidence_snapshot_test VALUES (2,300)"))
            assert reader.execute(text("SELECT SUM(amount) FROM synthetic_evidence_snapshot_test")).scalar()==100
            with pytest.raises(DBAPIError):
                reader.execute(text("UPDATE synthetic_evidence_snapshot_test SET amount=999"))
        with Session(engine) as reader:
            begin_consistent_read(reader)
            assert reader.execute(text("SELECT SUM(amount) FROM synthetic_evidence_snapshot_test")).scalar()==500
    finally:
        with engine.begin() as conn:
            conn.execute(text("DROP TABLE synthetic_evidence_snapshot_test"))
        engine.dispose()
