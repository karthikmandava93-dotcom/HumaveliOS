"""Rehearse the additive upgrade against the legacy schema, never a live database."""
import base64
import hashlib
import os
import sys
from datetime import datetime, timedelta
from pathlib import Path

from sqlalchemy import create_engine, inspect, select
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import legacy_schema_fixture as legacy


def test_upgrade_preserves_legacy_records_and_enables_friction(tmp_path):
    # Ignore ambient DATABASE_URL. PostgreSQL is opt-in, loopback-only and must be empty.
    url = os.getenv("HUMAVELIOS_MIGRATION_TEST_URL") or f"sqlite:///{(tmp_path / 'legacy.db').as_posix()}"
    parsed = make_url(url)
    if parsed.get_backend_name() != "sqlite":
        assert parsed.get_backend_name() == "postgresql"
        assert parsed.host in {"localhost", "127.0.0.1", "::1"}
        assert parsed.database == "humavelios_migration_test"
    else:
        assert not os.getenv("HUMAVELIOS_MIGRATION_TEST_URL"), "SQLite uses a fresh temporary file only"
    os.environ["DATABASE_URL"] = url
    os.environ["PEOPLEOS_ADMIN_EMAIL"] = "legacy-admin@example.com"
    password = "Synthetic!Legacy9Pass"
    os.environ["PEOPLEOS_ADMIN_PASSWORD"] = password
    os.environ.pop("PEOPLEOS_MFA_TOTP_SECRET", None)
    old_engine = create_engine(url)
    assert not inspect(old_engine).get_table_names(), "Migration rehearsal requires an empty database"
    legacy.Base.metadata.create_all(old_engine)
    salt = b"synthetic-salt-1"
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 310_000, dklen=32)
    now = datetime.utcnow()
    with Session(old_engine) as db:
        for role in ("admin", "hr", "employee"):
            db.add(legacy.User(email=f"legacy-{role}@example.com", role=role,
                password_hash=base64.urlsafe_b64encode(digest).decode(),
                password_salt=base64.urlsafe_b64encode(salt).decode(), is_active=True))
        employee = legacy.Employee(employee_id="LEGACY-001", full_name="Synthetic legacy employee",
            email="legacy-employee@example.com", department="Operations", designation="Analyst",
            employment_type="Full-Time", date_of_joining=now-timedelta(days=90), status="Active")
        db.add(employee)
        db.flush()
        goal = legacy.PerformanceGoal(employee_id=employee.id, title="Legacy overdue goal",
            progress=10, status="In Progress", due_date=now-timedelta(days=10),
            created_at=now-timedelta(days=60), updated_at=now-timedelta(days=40))
        db.add(goal)
        db.flush()
        finding_id = f"performance_goal:{goal.id}"
        db.add(legacy.PeopleFrictionAction(finding_id=finding_id, status="in_progress",
            owner="legacy-hr@example.com", notes="Preserve this existing action"))
        db.add(legacy.AuditLog(actor_email="legacy-hr@example.com", action="LEGACY_EVENT",
            module="Synthetic", details="Preserve existing audit"))
        db.commit()
    old_engine.dispose()

    # Existing supported additive migration runners; no downgrade or destructive reset.
    from migrate import upgrade
    from migrate_1b import upgrade as upgrade_rbac
    from migrate_3 import upgrade as upgrade_friction
    from database import Base, engine, SessionLocal
    import models
    for _ in range(2):
        upgrade()
        upgrade_rbac()
        upgrade_friction()
    schema = inspect(engine)
    for table in Base.metadata.sorted_tables:
        assert schema.has_table(table.name), table.name
        assert set(table.columns.keys()) <= {col["name"] for col in schema.get_columns(table.name)}, table.name

    from main import app
    from fastapi.testclient import TestClient
    from security import auth_rate_limiter
    auth_rate_limiter.reset()
    with SessionLocal() as db:
        assert db.scalar(select(models.Employee).where(models.Employee.employee_id=="LEGACY-001")).full_name == "Synthetic legacy employee"
        user = db.scalar(select(models.User).where(models.User.email=="legacy-hr@example.com"))
        assert user.token_version == 1 and user.password_hash == base64.urlsafe_b64encode(digest).decode()
        assert db.scalar(select(models.AuditLog).where(models.AuditLog.action=="LEGACY_EVENT")).details == "Preserve existing audit"
    client = TestClient(app)
    assert client.get("/people-friction").status_code == 401
    login = client.post("/auth/login", json={"email":"legacy-hr@example.com","password":password})
    assert login.status_code == 200, login.text
    radar = client.get("/people-friction")
    assert radar.status_code == 200, radar.text
    finding = next(row for row in radar.json()["findings"] if row["id"] == finding_id)
    assert finding["priority"]["score"] is not None
    assert finding["action"]["status"] == "in_progress"
    assert finding["action"]["notes"] == "Preserve this existing action"
    created = client.post("/v2/friction-radar",json={"title":"Synthetic migration signal","department":"Operations","severity":"High","summary":"Migration rehearsal"})
    assert created.status_code == 201, created.text
    manual_id = created.json()["id"]
    moved = client.patch(f"/v2/friction-radar/{manual_id}/transition",json={"status":"Investigating"})
    assert moved.status_code == 200, moved.text
    workspace = client.get("/people-friction/workspace")
    assert workspace.status_code == 200, workspace.text
    assert any(row["id"] == manual_id and row["native_status"] == "Investigating" for row in workspace.json()["manual"])
    employee_client = TestClient(app)
    assert employee_client.post("/auth/login",json={"email":"legacy-employee@example.com","password":password}).status_code == 200
    assert employee_client.get("/people-friction").status_code == 403
    assert employee_client.post("/v2/friction-radar",json={"title":"Denied","department":"Operations","summary":"Denied"}).status_code == 403
    client.close()
    employee_client.close()
    engine.dispose()
