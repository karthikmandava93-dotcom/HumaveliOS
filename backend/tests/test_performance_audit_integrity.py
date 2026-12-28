"""Synthetic goal/OKR mutations and their audit records must commit together."""
import base64
import json
import os
import sys
from datetime import datetime
from pathlib import Path


def test_performance_audit_integrity(tmp_path):
    os.environ["DATABASE_URL"] = "sqlite:///" + (tmp_path / "performance_audit.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL", "PEOPLEOS_ADMIN_PASSWORD", "PEOPLEOS_MFA_TOTP_SECRET"):
        os.environ.pop(key, None)
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from main import app, hash_password
    from database import SessionLocal
    from models import User, Employee, UserEmployeeLink, PerformanceGoal, PerformanceObjective, PerformanceKeyResult, AuditLog
    from fastapi.testclient import TestClient
    from sqlalchemy import event
    import pytest

    password = "Synthetic!GoalAudit99"
    salt = b"synthetic-goal-audit"
    with SessionLocal() as db:
        hr = User(email="goal-audit-hr@example.com", role="hr", is_active=True,
                  password_hash=hash_password(password, salt), password_salt=base64.urlsafe_b64encode(salt).decode())
        employee_user = User(email="goal-audit-employee@example.com", role="employee", is_active=True,
                             password_hash=hash_password(password, salt), password_salt=base64.urlsafe_b64encode(salt).decode())
        employee = Employee(employee_id="GOAL-AUDIT", full_name="Synthetic employee", email=employee_user.email,
                            department="Test", designation="Analyst", employment_type="Full-Time",
                            date_of_joining=datetime.utcnow())
        db.add_all([hr, employee_user, employee])
        db.flush()
        employee_id = employee.id
        db.add(UserEmployeeLink(user_id=employee_user.id, employee_id=employee_id))
        db.commit()

    clients = {}
    for role in ("hr", "employee"):
        client = TestClient(app)
        response = client.post("/auth/login", json={"email": f"goal-audit-{role}@example.com", "password":password})
        assert response.status_code == 200, response.text
        clients[role] = client
    hr, employee = clients["hr"], clients["employee"]
    payload = {"employee_id":employee_id,"title":"Synthetic goal","progress":20,"status":"In Progress","cycle":"2027"}
    objective_url = "/goals/alignment/objectives"
    key_url = "/goals/alignment/key-results"
    objective_payload = {"title":"Synthetic objective","cycle":"2027"}

    def snapshot():
        with SessionLocal() as db:
            goals = [(g.id,g.title,g.progress,g.status,g.deleted_at,g.updated_at) for g in db.query(PerformanceGoal).order_by(PerformanceGoal.id)]
            objectives = [(o.id,o.title,o.cycle) for o in db.query(PerformanceObjective).order_by(PerformanceObjective.id)]
            results = [(k.id,k.objective_id,k.goal_id,k.actual,k.updated_at) for k in db.query(PerformanceKeyResult).order_by(PerformanceKeyResult.id)]
            audits = [(a.id,a.action,a.target_id,a.details) for a in db.query(AuditLog).filter_by(module="Performance & Goals").order_by(AuditLog.id)]
            return goals, objectives, results, audits

    def fail_audit(*args):
        if args[-1].module == "Performance & Goals":
            raise RuntimeError("synthetic performance audit failure")

    def verify_rollback(method, url, body=None):
        before = snapshot()
        event.listen(AuditLog, "before_insert", fail_audit)
        try:
            with pytest.raises(RuntimeError, match="synthetic performance audit failure"):
                hr.request(method, url, **({"json":body} if body is not None else {}))
        finally:
            event.remove(AuditLog, "before_insert", fail_audit)
        assert snapshot() == before

    verify_rollback("POST", "/goals", payload)
    created = hr.post("/goals", json=payload)
    assert created.status_code == 201, created.text
    goal = created.json()
    url = f"/goals/{goal['id']}"
    assert employee.get(url).status_code == 200
    assert employee.put(url,json={"title":"Unauthorized"}).status_code == 403
    verify_rollback("PUT", url, {"title":"Changed title","progress":50})
    updated = hr.put(url, json={"title":"Updated goal","progress":50})
    assert updated.status_code == 200, updated.text
    verify_rollback("PATCH",url+"/status",{"status":"Completed"})
    status = hr.patch(url+"/status",json={"status":"Completed"})
    assert status.status_code == 200 and status.json()["progress"] == 100
    history = hr.get(url+"/history").json()
    latest = next(a for a in history if a["action"]=="GOAL_STATUS_UPDATED")
    details = json.loads(latest["details"])
    assert details["previous_status"]=="In Progress" and details["new_status"]=="Completed"
    assert details["employee_id"] == employee_id

    verify_rollback("POST",objective_url,objective_payload)
    objective = hr.post(objective_url,json=objective_payload)
    assert objective.status_code == 201, objective.text
    key_payload = {"objective_id":objective.json()["id"],"goal_id":goal["id"],"metric":"Synthetic metric","target":10}
    verify_rollback("POST",key_url,key_payload)
    key = hr.post(key_url,json=key_payload)
    assert key.status_code == 201, key.text
    alignment = hr.get("/goals/alignment").json()
    item = next(k for k in alignment["key_results"] if k["id"]==key.json()["id"])
    key_update_url = key_url+"/"+str(item["id"])
    key_update = {"actual":5,"expected_updated_at":item["updated_at"]}
    verify_rollback("PATCH",key_update_url,key_update)
    changed = hr.patch(key_update_url,json=key_update)
    assert changed.status_code == 200 and changed.json()["actual"]==5

    verify_rollback("DELETE",url)
    assert hr.delete(url).status_code==200
    assert hr.get(url).status_code==404
    verify_rollback("POST",url+"/restore")
    assert hr.post(url+"/restore").status_code==200
    assert hr.get(url).status_code==200
    after = snapshot()
    assert [row[1] for row in after[3]]==["GOAL_CREATED","GOAL_UPDATED","GOAL_STATUS_UPDATED","OBJECTIVE_CREATED",
                                         "KEY_RESULT_CREATED","KEY_RESULT_UPDATED","GOAL_ARCHIVED","GOAL_RESTORED"]
    assert all(row[2] for row in after[3])
