"""Synthetic policy lifecycle, authorization and immutable acknowledgement regression."""
import base64
import os
import sys
from datetime import datetime, timezone, timedelta
from pathlib import Path


def test_policy_lifecycle(tmp_path):
    os.environ["DATABASE_URL"] = "sqlite:///" + (tmp_path / "policy.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL", "PEOPLEOS_ADMIN_PASSWORD", "PEOPLEOS_MFA_TOTP_SECRET"):
        os.environ.pop(key, None)
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from main import app, hash_password
    from database import SessionLocal
    from models import AuditLog, Employee, User, UserEmployeeLink, PolicyAcknowledgement
    from fastapi.testclient import TestClient
    from sqlalchemy import event
    import pytest
    password = "Synthetic!Policy9"
    salt = b"synthetic-policy"
    ids = {}
    with SessionLocal() as db:
        for name, role in (("hr", "hr"), ("admin", "admin"), ("manager", "manager"),
                           ("employee", "employee"), ("other", "employee"), ("unlinked", "employee")):
            user = User(email=f"policy-{name}@example.com", role=role, password_hash=hash_password(password, salt),
                        password_salt=base64.urlsafe_b64encode(salt).decode(), is_active=True)
            employee = Employee(employee_id="POL-" + name, full_name="Synthetic " + name, email=user.email,
                                department="Test", designation="Analyst", employment_type="Full-Time",
                                date_of_joining=datetime.utcnow(), manager="Synthetic manager")
            db.add_all([user, employee])
            db.flush()
            ids[name] = employee.id
            if name != "unlinked":
                db.add(UserEmployeeLink(user_id=user.id, employee_id=employee.id))
        db.commit()
    clients = {}
    for name in ids:
        client = TestClient(app)
        response = client.post("/auth/login", json={"email": f"policy-{name}@example.com", "password": password})
        assert response.status_code == 200, response.text
        clients[name] = client
    hr, admin, manager, emp, other, unlinked = [clients[n] for n in ("hr", "admin", "manager", "employee", "other", "unlinked")]
    base = "/compliance"
    url = base + "/policies"
    assert TestClient(app).get(url).status_code == 401
    assert emp.get(base+"/access").json() == {"role":"employee", "can_manage":False, "can_acknowledge":True}
    assert emp.get(url).headers["cache-control"] == "no-store"
    assert unlinked.get(base+"/access").json()["can_acknowledge"] is False
    due = (datetime.now(timezone.utc).date()+timedelta(days=5)).isoformat()
    payload = {"code":"WORKPLACE", "title":"Synthetic policy", "category":"Conduct", "body":"Read this sample policy.", "due_date":due}
    for client in (emp, manager, admin):
        assert client.post(url, json=payload).status_code == 403
    assert hr.post(url, json={**payload,"due_date":"2000-01-01"}).status_code == 400
    created = hr.post(url, json=payload)
    assert created.status_code == 201, created.text
    first = created.json()["id"]
    first_url = url + f"/{first}"
    assert created.json()["status"] == "Draft" and created.json()["revision"] == 1
    assert hr.post(url, json=payload).status_code == 409
    assert emp.get(url).json() == []
    assert admin.get(url).json() == []
    assert manager.get(url).json() == []
    assert hr.get(base+"/summary").json()=={"total":1,"draft":1,"published":0,"archived":0}
    assert hr.get(base+"/summary").headers["cache-control"]=="no-store"
    assert TestClient(app).get(base+"/summary").status_code==401
    assert [p["id"] for p in hr.get(url+"?status=Draft&code=WORKPLACE").json()] == [first]
    for client in (emp, admin, manager, unlinked):
        assert client.get(url+"?status=Draft&code=WORKPLACE").json() == []
        assert client.get(base+"/summary").json()=={"total":0,"draft":0,"published":0,"archived":0}
    assert hr.get(url+"?status=invalid").status_code == 422
    assert hr.get(url+"?code=bad%20code").status_code == 422
    assert emp.post(first_url+"/acknowledge", json={"acknowledged":True}).status_code == 404
    assert emp.patch(first_url, json={"action":"publish"}).status_code == 403
    assert hr.get(first_url+"/coverage").status_code == 404
    assert hr.patch(first_url, json={"action":"publish"}).status_code == 200
    assert hr.patch(first_url, json={"action":"publish"}).status_code == 409
    assert unlinked.get(url).json() == []
    assert unlinked.post(first_url+"/acknowledge", json={"acknowledged":True}).status_code == 403
    assert emp.get(url).json()[0]["body"] == payload["body"]
    assert emp.post(first_url+"/acknowledge", json={"acknowledged":True,"employee_id":ids["other"]}).status_code == 422
    assert emp.post(first_url+"/acknowledge", json={"acknowledged":False}).status_code == 422
    assert emp.get(first_url+"/coverage").status_code == 403
    assert manager.get(first_url+"/coverage").status_code == 403
    assert admin.get(first_url+"/coverage").status_code == 403
    def fail_audit(*args):
        raise RuntimeError("synthetic policy audit failure")
    event.listen(AuditLog, "before_insert", fail_audit)
    try:
        with pytest.raises(RuntimeError, match="synthetic policy audit failure"):
            emp.post(first_url+"/acknowledge", json={"acknowledged":True})
    finally:
        event.remove(AuditLog, "before_insert", fail_audit)
    assert emp.get(url).json()[0]["acknowledged_at"] is None
    receipt = emp.post(first_url+"/acknowledge", json={"acknowledged":True})
    assert receipt.status_code == 201, receipt.text
    assert emp.post(first_url+"/acknowledge", json={"acknowledged":True}).status_code == 409
    assert other.get(url).json()[0]["acknowledged_at"] is None
    assert manager.get(url).json()[0]["acknowledged_at"] is None
    report = hr.get(first_url+"/coverage").json()
    assert report["eligible"] == 5 and report["acknowledged"] == 1 and report["pending"] == 4
    assert len(hr.get(first_url+"/coverage?limit=2&offset=2").json()["records"]) == 2
    filtered = hr.get(first_url+"/coverage?receipt_status=acknowledged").json()
    assert filtered["eligible"] == 5 and filtered["pending"] == 4
    assert [r["employee_id"] for r in filtered["records"]] == ["POL-employee"]
    pending = hr.get(first_url+"/coverage?receipt_status=pending&limit=1&offset=1").json()
    assert len(pending["records"]) == 1 and pending["records"][0]["acknowledged_at"] is None
    assert hr.get(first_url+"/coverage?receipt_status=overdue").json()["records"] == []
    assert hr.get(first_url+"/coverage?employee_code=POL-other&receipt_status=pending").json()["records"][0]["employee_id"] == "POL-other"
    assert hr.get(first_url+"/coverage?employee_code=POL-other&receipt_status=acknowledged").json()["records"] == []
    assert hr.get(first_url+"/coverage?receipt_status=invalid").status_code == 422
    for client in (admin, manager, emp):
        assert client.get(first_url+"/coverage?receipt_status=pending&employee_code=POL-other").status_code == 403
    second = hr.post(url,json={**payload,"title":"Synthetic revised policy","body":"New text."}).json()
    assert second["revision"] == 2
    second_url = url + f"/{second['id']}"
    assert hr.patch(second_url,json={"action":"publish"}).status_code == 200
    visible = emp.get(url).json()
    assert [p["status"] for p in visible] == ["Published","Archived"]
    assert visible[0]["acknowledged_at"] is None and visible[1]["acknowledged_at"] == receipt.json()["acknowledged_at"]
    assert len(other.get(url).json()) == 1
    assert emp.get(base+"/summary").json()=={"total":2,"draft":0,"published":1,"archived":1}
    assert other.get(base+"/summary").json()=={"total":1,"draft":0,"published":1,"archived":0}
    assert [p["id"] for p in emp.get(url+"?status=Archived&code=WORKPLACE").json()] == [first]
    assert other.get(url+"?status=Archived&code=WORKPLACE").json() == []
    assert [p["id"] for p in hr.get(url+"?status=Published&code=WORKPLACE&limit=1").json()] == [second["id"]]
    assert hr.get(url+"?status=Published&code=WORKPLACE&limit=1&offset=1").json() == []
    assert hr.get(url+"?code=UNKNOWN_CODE").json() == []
    assert emp.post(first_url+"/acknowledge",json={"acknowledged":True}).status_code == 404
    historic = hr.get(first_url+"/coverage").json()
    assert historic["scope"] == "historical_receipts" and historic["eligible"] is None and historic["acknowledged"] == 1
    assert hr.get(first_url+"/coverage?receipt_status=pending").json()["records"] == []
    assert hr.get(first_url+"/coverage?receipt_status=acknowledged&employee_code=POL-employee").json()["records"][0]["employee_id"] == "POL-employee"
    assert emp.post(second_url+"/acknowledge",json={"acknowledged":True}).status_code == 201
    assert hr.patch(second_url,json={"action":"archive"}).status_code == 200
    assert other.get(url).json() == []
    assert len(emp.get(url).json()) == 2
    with SessionLocal() as db:
        assert db.query(PolicyAcknowledgement).count() == 2
        assert db.query(AuditLog).filter(AuditLog.module == "Compliance & Policies").count() >= 8

    # A synthetic deadline boundary: UTC due date is inclusive; late receipts remain valid.
    from unittest.mock import patch
    from datetime import time
    boundary = datetime.now(timezone.utc).date()
    third = hr.post(url, json={**payload, "code":"TIMING", "due_date":boundary.isoformat()}).json()
    third_url = url + f"/{third['id']}"
    assert hr.patch(third_url, json={"action":"publish"}).status_code == 200
    on_deadline = datetime.combine(boundary, time(23, 59, 59))
    after_deadline = datetime.combine(boundary + timedelta(days=1), time.min)
    with patch("compliance_router.now", return_value=on_deadline):
        assert emp.post(third_url+"/acknowledge", json={"acknowledged":True}).status_code == 201
    with patch("compliance_router.now", return_value=after_deadline):
        assert other.post(third_url+"/acknowledge", json={"acknowledged":True}).status_code == 201
        report = hr.get(third_url+"/coverage").json()
        assert (report["eligible"],report["acknowledged"],report["on_time"],report["late"],report["pending"],report["overdue"]) == (5,2,1,1,3,3)
        timely = hr.get(third_url+"/coverage?receipt_status=on_time").json()
        assert [(r["employee_id"],r["receipt_timing"]) for r in timely["records"]] == [("POL-employee","on_time")]
        late = hr.get(third_url+"/coverage?receipt_status=late").json()
        assert [(r["employee_id"],r["receipt_timing"]) for r in late["records"]] == [("POL-other","late")]
        assert hr.patch(third_url,json={"action":"archive"}).status_code == 200
    archived = hr.get(third_url+"/coverage?receipt_status=late").json()
    assert archived["eligible"] is None and archived["pending"] is None
    assert (archived["acknowledged"], archived["on_time"], archived["late"]) == (2,1,1)
    assert [r["employee_id"] for r in archived["records"]] == ["POL-other"]
