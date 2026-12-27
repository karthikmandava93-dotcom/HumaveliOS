"""Synthetic regression for exact, unambiguous manager reporting authorization."""
import base64
import os
import sys
from datetime import datetime
from pathlib import Path


def test_manager_identity_scope(tmp_path):
    os.environ["DATABASE_URL"] = "sqlite:///" + (tmp_path / "manager_identity.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL", "PEOPLEOS_ADMIN_PASSWORD", "PEOPLEOS_MFA_TOTP_SECRET"):
        os.environ.pop(key, None)
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from main import app, hash_password
    from database import SessionLocal
    from models import Employee, User, UserEmployeeLink, PerformanceGoal, OnboardingPlan, OnboardingTask
    from fastapi.testclient import TestClient

    password = "Synthetic!Manager99"
    salt = b"synthetic-manager-scope"
    managers = ("first", "second", "unique", "account-only", "conflict")
    employees, tasks = {}, {}
    with SessionLocal() as db:
        users = {}
        for name in managers + ("owner",):
            user = User(email=f"manager-scope-{name}@example.com",
                        role="employee" if name == "owner" else "manager",
                        is_active=True, password_hash=hash_password(password, salt),
                        password_salt=base64.urlsafe_b64encode(salt).decode())
            db.add(user)
            users[name] = user
        db.flush()

        def record(key, name=None, email=None, manager=None, deleted=False, inactive=False):
            row = Employee(employee_id="MGR-" + key, full_name=name or "Synthetic " + key,
                           email=email or f"mgr-record-{key}@example.com", manager=manager,
                           department="Test", designation="Analyst", employment_type="Full-Time",
                           date_of_joining=datetime.utcnow(), deleted_at=datetime.utcnow() if deleted else None,
                           is_active=not inactive)
            db.add(row)
            db.flush()
            db.add(PerformanceGoal(employee_id=row.id, title="Synthetic goal " + key))
            plan = OnboardingPlan(employee_id=row.id, role_title="Analyst", department="Test")
            db.add(plan)
            db.flush()
            task = OnboardingTask(plan_id=plan.id, phase="day_30", title="Synthetic task " + key)
            db.add(task)
            db.flush()
            employees[key], tasks[key] = row.id, task.id
            return row

        record("first", name="Shared Manager", email=users["first"].email)
        record("second", name=" shared manager ", email=users["second"].email)
        record("unique", name="Unique Manager", email=users["unique"].email)
        record("deleted-name", name="Unique Manager", deleted=True)
        claimed = record("claimed", email=users["conflict"].email)
        db.add(UserEmployeeLink(user_id=users["owner"].id, employee_id=claimed.id))
        record("ambiguous", manager="SHARED MANAGER")
        record("first-email", manager=users["first"].email.upper())
        record("first-id", manager=" MGR-first ", inactive=True)
        record("second-email", manager=users["second"].email)
        record("unique-name", manager="unique manager")
        record("account-email", manager=users["account-only"].email)
        record("claimed-report", manager=users["conflict"].email)
        record("deleted-report", manager=users["first"].email, deleted=True)
        db.commit()

    expected = {
        "first": {"first-email", "first-id"},
        "second": {"second-email"},
        "unique": {"unique-name"},
        "account-only": {"account-email"},
        "conflict": set(),
    }
    clients = {}
    for name in managers:
        client = TestClient(app)
        response = client.post("/auth/login", json={"email": f"manager-scope-{name}@example.com", "password": password})
        assert response.status_code == 200, response.text
        clients[name] = client
        ids = {employees[key] for key in expected[name]}
        response = client.get("/employees/search")
        assert response.status_code == 200, response.text
        assert {row["id"] for row in response.json()} == ids
        response = client.get("/goals")
        assert response.status_code == 200, response.text
        own = {employees[name]} if name in ("first", "second", "unique") else set()
        assert {row["employee_id"] for row in response.json()} == ids | own
        response = client.get("/onboarding")
        assert response.status_code == 200, response.text
        assert {row["employee_id"] for row in response.json()} == ids | own

    first = clients["first"]
    second = clients["second"]
    for name, client in (("ambiguous", first), ("ambiguous", second), ("second-email", first),
                         ("deleted-report", first), ("claimed-report", clients["conflict"])):
        assert client.get("/employees/" + str(employees[name])).status_code == 403
        assert client.get("/goals", params={"employee_id": employees[name]}).status_code == 403
        assert client.patch("/onboarding/tasks/" + str(tasks[name]), json={"is_completed": True}).status_code == 403
    assert first.patch("/onboarding/tasks/" + str(tasks["first-email"]), json={"is_completed": True}).status_code == 200
    with SessionLocal() as db:
        assert db.get(OnboardingTask, tasks["first-email"]).is_completed
        assert not db.get(OnboardingTask, tasks["ambiguous"]).is_completed
        assert not db.get(OnboardingTask, tasks["claimed-report"]).is_completed
