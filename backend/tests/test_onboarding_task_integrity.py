"""Synthetic task/progress/audit transaction and exact completion regression."""
import base64
import os
import sys
from datetime import datetime
from pathlib import Path


def test_onboarding_task_integrity(tmp_path):
    os.environ["DATABASE_URL"] = "sqlite:///" + (tmp_path / "onboarding_integrity.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL", "PEOPLEOS_ADMIN_PASSWORD", "PEOPLEOS_MFA_TOTP_SECRET"):
        os.environ.pop(key, None)
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from main import app, hash_password
    from database import SessionLocal
    from models import Employee, User, UserEmployeeLink, OnboardingPlan, OnboardingTask, AuditLog
    from fastapi.testclient import TestClient
    from sqlalchemy import event
    import pytest

    password = "Synthetic!Onboarding99"
    salt = b"synthetic-onboarding"
    with SessionLocal() as db:
        hr = User(email="onboarding-integrity-hr@example.com", role="hr", is_active=True,
                  password_hash=hash_password(password, salt), password_salt=base64.urlsafe_b64encode(salt).decode())
        employee_user = User(email="onboarding-integrity-employee@example.com", role="employee", is_active=True,
                             password_hash=hash_password(password, salt), password_salt=base64.urlsafe_b64encode(salt).decode())
        employee = Employee(employee_id="ONB-INTEGRITY", full_name="Synthetic employee", email=employee_user.email,
                            department="Test", designation="Analyst", employment_type="Full-Time",
                            date_of_joining=datetime.utcnow())
        db.add_all([hr, employee_user, employee])
        db.flush()
        employee_id = employee.id
        db.add(UserEmployeeLink(user_id=employee_user.id, employee_id=employee_id))
        plan = OnboardingPlan(employee_id=employee_id, role_title="Analyst", department="Test",
                              progress=99, status="In Progress")
        db.add(plan)
        db.flush()
        plan_id = plan.id
        tasks = [OnboardingTask(plan_id=plan_id, title=f"Synthetic task {i}", phase="day_30",
                                is_completed=i<198, completed_at=datetime.utcnow() if i<198 else None)
                 for i in range(200)]
        db.add_all(tasks)
        db.flush()
        pending_a, pending_b = tasks[-2].id, tasks[-1].id
        db.commit()

    clients = {}
    for role in ("hr", "employee"):
        client = TestClient(app)
        response = client.post("/auth/login", json={"email": f"onboarding-integrity-{role}@example.com", "password": password})
        assert response.status_code == 200, response.text
        clients[role] = client
    hr, employee = clients["hr"], clients["employee"]
    add_url = f"/onboarding/{employee_id}/tasks"

    def snapshot():
        with SessionLocal() as db:
            plan = db.get(OnboardingPlan, plan_id)
            tasks = db.query(OnboardingTask).filter_by(plan_id=plan_id).order_by(OnboardingTask.id).all()
            events = db.query(AuditLog).filter(AuditLog.action.in_(
                ["ONBOARDING_TASK_ADDED", "ONBOARDING_TASK_UPDATED", "ONBOARDING_TASK_DELETED"])).count()
            return (plan.progress, plan.status, [(t.id,t.is_completed,t.completed_at) for t in tasks],events)

    # 199 out of 200 cannot round to Completed, and repeat completion preserves its date.
    assert employee.patch(f"/onboarding/tasks/{pending_a}", json={"is_completed": True}).status_code == 200
    after = snapshot()
    assert after[:2] == (99, "In Progress")
    assert sum(row[1] for row in after[2]) == 199
    completed_at = next(row[2] for row in after[2] if row[0] == pending_a)
    assert employee.patch(f"/onboarding/tasks/{pending_a}", json={"is_completed": True}).status_code == 200
    assert next(row[2] for row in snapshot()[2] if row[0] == pending_a) == completed_at
    assert employee.patch(f"/onboarding/tasks/{pending_b}", json={"is_completed": True}).status_code == 200
    assert snapshot()[:2] == (100, "Completed")

    new_task = {"title":"Synthetic extra task", "phase":"day_30", "category":"General", "due_day":5}
    result = hr.post(add_url, json=new_task)
    assert result.status_code == 200, result.text
    new_id = result.json()["id"]
    assert snapshot()[:2] == (99, "In Progress")
    assert employee.delete(f"/onboarding/tasks/{new_id}").status_code == 403

    # A task event insertion failure must roll back both task and progress, for each mutation.
    def fail_audit(mapper, connection, target):
        if target.action.startswith("ONBOARDING_TASK_"):
            raise RuntimeError("synthetic onboarding audit failure")
    before = snapshot()
    event.listen(AuditLog, "before_insert", fail_audit)
    try:
        operations = [
            lambda: hr.post(add_url, json=new_task),
            lambda: employee.patch(f"/onboarding/tasks/{new_id}", json={"is_completed": True}),
            lambda: hr.delete(f"/onboarding/tasks/{new_id}"),
        ]
        for operation in operations:
            with pytest.raises(RuntimeError, match="synthetic onboarding audit failure"):
                operation()
            assert snapshot() == before
    finally:
        event.remove(AuditLog, "before_insert", fail_audit)

    assert hr.delete(f"/onboarding/tasks/{new_id}").status_code == 200
    after_delete = snapshot()
    assert after_delete[:2] == (100, "Completed")
    assert len(after_delete[2]) == 200
    assert after_delete[3] == before[3]+1
    with SessionLocal() as db:
        event_row = db.query(AuditLog).filter_by(action="ONBOARDING_TASK_DELETED",target_id=str(new_id)).one()
        assert event_row.actor_role == "hr" and event_row.result == "allowed"
