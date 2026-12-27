"""Synthetic regression: explicit employee ownership must take precedence over legacy matching."""
import base64
import os
import sys
from datetime import datetime
from pathlib import Path


def test_employee_identity_precedence(tmp_path):
    os.environ["DATABASE_URL"] = "sqlite:///" + (tmp_path / "identity.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL", "PEOPLEOS_ADMIN_PASSWORD", "PEOPLEOS_MFA_TOTP_SECRET"):
        os.environ.pop(key, None)
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from main import app, hash_password
    from database import SessionLocal
    from models import Employee, User, UserEmployeeLink, PerformanceGoal, OnboardingPlan, OnboardingTask, AuditLog
    from fastapi.testclient import TestClient

    password = "Synthetic!Identity99"
    salt = b"synthetic-identity"
    accounts = ("owner", "conflict", "legacy", "deleted_link", "deleted_email")
    records = {}
    task_ids = {}
    with SessionLocal() as db:
        users = {}
        for name in accounts:
            user = User(email=f"identity-{name}@example.com", role="employee", is_active=True,
                        password_hash=hash_password(password, salt),
                        password_salt=base64.urlsafe_b64encode(salt).decode())
            db.add(user)
            users[name] = user
        db.flush()

        def employee(name, email, deleted=False, inactive=False):
            row = Employee(employee_id="IDENTITY-" + name, full_name="Synthetic " + name, email=email,
                           department="Test", designation="Analyst", employment_type="Full-Time",
                           date_of_joining=datetime.utcnow(), deleted_at=datetime.utcnow() if deleted else None,
                           is_active=not inactive)
            db.add(row)
            db.flush()
            db.add(PerformanceGoal(employee_id=row.id, title="Synthetic goal " + name))
            plan = OnboardingPlan(employee_id=row.id, role_title="Analyst", department="Test")
            db.add(plan)
            db.flush()
            task = OnboardingTask(plan_id=plan.id, phase="day_30", title="Synthetic task " + name)
            db.add(task)
            db.flush()
            records[name], task_ids[name] = row.id, task.id
            return row

        # Owner has an explicit link to a record with another account's email.
        # A separate legacy record matches the owner's email but must not override the link.
        claimed = employee("claimed", users["conflict"].email)
        employee("owner_email", users["owner"].email)
        employee("legacy", users["legacy"].email, inactive=True)
        deleted = employee("deleted_link", "deleted-explicit@example.com", deleted=True)
        employee("deleted_link_email", users["deleted_link"].email)
        employee("deleted_email", users["deleted_email"].email, deleted=True)
        db.add_all([UserEmployeeLink(user_id=users["owner"].id, employee_id=claimed.id),
                    UserEmployeeLink(user_id=users["deleted_link"].id, employee_id=deleted.id)])
        db.commit()

    rejected_login = TestClient(app).post("/auth/login", json={"email": "identity-owner@example.com", "password": "incorrect synthetic password"})
    assert rejected_login.status_code == 401
    with SessionLocal() as db:
        event = db.query(AuditLog).filter_by(action="LOGIN_FAILED", actor_email="identity-owner@example.com").one()
        assert event.result == "denied"

    clients = {}
    for name in accounts:
        client = TestClient(app)
        response = client.post("/auth/login", json={"email": f"identity-{name}@example.com", "password": password})
        assert response.status_code == 200, response.text
        clients[name] = client

    for name, expected in (("owner", "claimed"), ("legacy", "legacy")):
        client = clients[name]
        profile = client.get("/employees/me")
        assert profile.status_code == 200, profile.text
        assert profile.json()["id"] == records[expected]
        goals = client.get("/goals")
        assert goals.status_code == 200, goals.text
        assert {g["employee_id"] for g in goals.json()} == {records[expected]}
        onboarding = client.get("/onboarding")
        assert onboarding.status_code == 200, onboarding.text
        assert {p["employee_id"] for p in onboarding.json()} == {records[expected]}

    for name in ("conflict", "deleted_link", "deleted_email"):
        client = clients[name]
        assert client.get("/employees/me").status_code == 404
        assert client.get("/goals").status_code == 404
        assert client.get("/goals/summary").status_code == 404
        assert client.get("/onboarding").json() == []
    denied = clients["conflict"].patch("/onboarding/tasks/" + str(task_ids["claimed"]), json={"is_completed": True})
    assert denied.status_code == 403, denied.text
    with SessionLocal() as db:
        assert not db.get(OnboardingTask, task_ids["claimed"]).is_completed

    permitted = clients["owner"].patch("/onboarding/tasks/" + str(task_ids["claimed"]), json={"is_completed": True})
    assert permitted.status_code == 200, permitted.text
    assert clients["owner"].patch("/onboarding/tasks/" + str(task_ids["owner_email"]), json={"is_completed": True}).status_code == 403
    with SessionLocal() as db:
        assert db.get(OnboardingTask, task_ids["claimed"]).is_completed
        assert not db.get(OnboardingTask, task_ids["owner_email"]).is_completed
