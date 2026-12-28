"""Synthetic attendance and leave workflow, isolation, and transaction regression."""
import base64
import os
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

def test_attendance_leave_workflow(tmp_path):
    os.environ["DATABASE_URL"] = "sqlite:///" + (tmp_path / "attendance.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL", "PEOPLEOS_ADMIN_PASSWORD", "PEOPLEOS_MFA_TOTP_SECRET"):
        os.environ.pop(key, None)
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from main import app, hash_password
    from database import SessionLocal
    from models import AuditLog, AttendanceRecord, Employee, LeaveRequest, User, UserEmployeeLink
    from fastapi.testclient import TestClient
    from sqlalchemy import event
    import pytest

    password = "Synthetic!Attendance9"
    salt = b"synthetic-attendance"
    ids = {}
    with SessionLocal() as db:
        for name, role in (("hr", "hr"), ("admin", "admin"), ("manager", "manager"),
                           ("employee", "employee"), ("other", "employee"), ("unlinked", "employee")):
            user = User(email=f"atl-{name}@example.com", role=role, password_hash=hash_password(password, salt),
                        password_salt=base64.urlsafe_b64encode(salt).decode(), is_active=True)
            employee = Employee(employee_id="ATL-" + name, full_name="Synthetic " + name, email=user.email,
                                department="Test", designation="Analyst", employment_type="Full-Time",
                                date_of_joining=datetime.utcnow(), manager="Synthetic manager")
            db.add_all([user, employee])
            db.flush()
            ids[name] = (user.id, employee.id)
            if name != "unlinked":
                db.add(UserEmployeeLink(user_id=user.id, employee_id=employee.id))
        db.commit()
    clients = {}
    for name in ids:
        client = TestClient(app)
        response = client.post("/auth/login", json={"email": f"atl-{name}@example.com", "password": password})
        assert response.status_code == 200, response.text
        clients[name] = client
    hr, admin, manager, emp, other, unlinked = [clients[n] for n in ("hr", "admin", "manager", "employee", "other", "unlinked")]
    base = "/attendance-leave"
    assert TestClient(app).get(base + "/access").status_code == 401
    assert unlinked.get(base + "/access").json()["own_employee_id"] is None
    assert unlinked.post(base + "/clock/in").status_code == 403
    assert emp.get(base + "/access").headers["cache-control"] == "no-store"
    assert emp.get(base + "/directory").status_code == 403
    assert admin.get(base + "/directory").status_code == 403
    assert manager.get(base + "/managers").status_code == 403
    employee_id, manager_user = ids["employee"][1], ids["manager"][0]
    assert emp.put(base + "/reporting", json={"employee_id": employee_id, "manager_user_id": manager_user}).status_code == 403
    assert hr.put(base + "/reporting", json={"employee_id": ids["manager"][1], "manager_user_id": manager_user}).status_code == 400

    # Rollback record if the audit insert fails.
    def fail_audit(*args):
        raise RuntimeError("synthetic attendance audit failure")
    event.listen(AuditLog, "before_insert", fail_audit)
    try:
        with pytest.raises(RuntimeError, match="synthetic attendance audit failure"):
            emp.post(base + "/clock/in")
    finally:
        event.remove(AuditLog, "before_insert", fail_audit)
    assert emp.get(base + "/attendance").json() == []
    check_in = emp.post(base + "/clock/in")
    assert check_in.status_code == 201, check_in.text
    assert check_in.json()["status"] == "Checked In"
    assert emp.get(base+"/attendance", params={"status":"Checked In"}).json()==[check_in.json()]
    assert emp.get(base+"/attendance", params={"status":"Completed"}).json()==[]
    assert emp.get(base+"/attendance", params={"status":"Invalid"}).status_code==422
    assert other.get(base+"/attendance", params={"status":"Checked In","employee_id":employee_id}).json()==[]
    assert admin.get(base+"/attendance", params={"status":"Checked In","employee_id":employee_id}).json()==[]
    assert manager.get(base+"/attendance", params={"status":"Checked In","employee_id":employee_id}).json()==[]
    assert emp.post(base + "/clock/in").status_code == 409
    assert other.get(base + "/attendance").json() == []
    assert manager.get(base + "/attendance").json() == []  # Name match is not authorization.
    assert {e["id"] for e in manager.get(base + "/directory").json()} == {ids["manager"][1]}
    assert admin.get(base + "/attendance").json() == []
    assert hr.put(base + "/reporting", json={"employee_id": employee_id, "manager_user_id": manager_user}).status_code == 200
    assert len(manager.get(base + "/attendance").json()) == 1
    assert {e["id"] for e in manager.get(base + "/directory").json()} == {ids["manager"][1], employee_id}
    assert other.post(base + "/clock/out").status_code == 409
    out = emp.post(base + "/clock/out")
    assert out.status_code == 200 and out.json()["worked_minutes"] >= 0
    day = out.json()["work_date"]
    for authorized in (hr, emp, manager):
        assert authorized.get(base+"/attendance",params={"status":"Completed","start":day,"end":day,"limit":1}).json()==[out.json()]
        assert authorized.get(base+"/attendance",params={"status":"Completed","start":day,"end":day,"limit":1,"offset":1}).json()==[]
        assert authorized.get(base+"/attendance",params={"status":"Checked In","start":day,"end":day}).json()==[]
    report = emp.get(base + f"/summary?start={day}&end={day}").json()
    assert report["daily_attendance"] == [{"date": day, "recorded": 1, "completed": 1, "open": 0}]
    assert other.get(base + f"/summary?start={day}&end={day}").json()["daily_attendance"] == []
    assert emp.post(base + "/clock/out").status_code == 409

    # Leave policies are explicit; no automatic entitlements or cross-account writes.
    new_type = {"code": "TEST", "label": "Synthetic leave"}
    assert emp.post(base + "/leave-types", json=new_type).status_code == 403
    created = hr.post(base + "/leave-types", json=new_type)
    assert created.status_code == 201, created.text
    leave_type = created.json()["id"]
    assert hr.post(base + "/leave-types", json=new_type).status_code == 409
    start = datetime.now(timezone.utc).date() + timedelta(days=1)
    if start.month == 12 and start.day > 25:
        start = date(start.year + 1, 1, 1)
    end = start + timedelta(days=1)
    request_data = {"leave_type_id": leave_type, "start_date": start.isoformat(), "end_date": end.isoformat()}
    preview_url=base+"/requests/preview"
    no_allocation=emp.get(preview_url,params=request_data)
    assert no_allocation.status_code==200 and no_allocation.headers["cache-control"]=="no-store"
    assert no_allocation.json()=={"requested_days":2,"year":start.year,"balance":None,"overlap":False,"can_submit":False}
    assert TestClient(app).get(preview_url,params=request_data).status_code==401
    assert unlinked.get(preview_url,params=request_data).status_code==403
    assert emp.get(preview_url,params={**request_data,"end_date":(start-timedelta(days=1)).isoformat()}).status_code==400
    assert emp.get(preview_url,params={**request_data,"leave_type_id":999999}).status_code==404
    assert emp.post(base + "/requests", json=request_data).status_code == 409
    allocation = {"employee_id": employee_id, "leave_type_id": leave_type, "year": start.year, "allocated_days": 3}
    assert manager.put(base + "/allocations", json=allocation).status_code == 403
    assert hr.put(base + "/allocations", json=allocation).status_code == 200
    assert manager.get(base + f"/allocations?year={start.year}").json() == []
    with SessionLocal() as db:
        count=db.query(LeaveRequest).count()
        audit_count=db.query(AuditLog).count()
    preview=emp.get(preview_url,params=request_data).json()
    assert preview["can_submit"] and preview["balance"]["available_days"]==3
    assert preview["balance"]["employee_id"]==employee_id
    assert not preview["overlap"]
    for c in (other,manager,admin,hr):
        own_preview=c.get(preview_url,params={**request_data,"employee_id":employee_id}).json()
        assert own_preview["balance"] is None and not own_preview["can_submit"]
    with SessionLocal() as db:
        assert db.query(LeaveRequest).count()==count
        assert db.query(AuditLog).count()==audit_count
    assert emp.post(base + "/requests", json={**request_data, "employee_id": ids["other"][1]}).status_code == 422
    assert emp.post(base + "/requests", json={**request_data, "end_date": (start-timedelta(days=1)).isoformat()}).status_code == 400
    created = emp.post(base + "/requests", json=request_data)
    assert created.status_code == 201, created.text
    rid = created.json()["id"]
    req = base + f"/requests/{rid}"
    balance_url = base + f"/allocations?year={start.year}"
    assert emp.get(balance_url).json()[0]["available_days"] == 1
    preview=emp.get(preview_url,params=request_data).json()
    assert preview["overlap"] and not preview["can_submit"]
    assert preview["balance"]["pending_days"]==2 and preview["balance"]["available_days"]==1
    assert other.get(balance_url).json() == []
    assert emp.post(base + "/requests", json=request_data).status_code == 409
    assert hr.put(base + "/allocations", json={**allocation, "allocated_days": 1}).status_code == 409
    approval = {"status": "Approved", "expected_version": 1}
    assert emp.patch(req, json=approval).status_code == 403
    assert other.patch(req, json=approval).status_code == 404
    assert admin.patch(req, json=approval).status_code == 404
    assert manager.patch(req, json={**approval, "expected_version": 9}).status_code == 409
    assert manager.patch(req, json=approval).status_code == 200
    assert manager.patch(req, json=approval).status_code == 409
    approved = emp.get(balance_url).json()[0]
    assert approved["approved_days"] == 2 and approved["pending_days"] == 0 and approved["available_days"] == 1
    approved_preview=emp.get(preview_url,params=request_data).json()
    assert approved_preview["overlap"] and approved_preview["balance"]["approved_days"]==2
    extra = start + timedelta(days=2)
    pending = emp.post(base + "/requests", json={**request_data, "start_date": extra.isoformat(), "end_date": extra.isoformat()})
    assert pending.status_code == 201, pending.text
    assert emp.get(balance_url).json()[0]["available_days"] == 0
    type_url = base + f"/leave-types/{leave_type}"
    retire = {"active":False,"expected_active":True}
    for c in (emp, manager, admin):
        assert c.patch(type_url,json=retire).status_code == 403
    event.listen(AuditLog,"before_insert",fail_audit)
    try:
        with pytest.raises(RuntimeError,match="synthetic attendance audit failure"):
            hr.patch(type_url,json=retire)
    finally:
        event.remove(AuditLog,"before_insert",fail_audit)
    assert hr.get(base+"/leave-types").json()[0]["active"] is True
    assert hr.patch(type_url,json=retire).status_code == 200
    assert hr.patch(type_url,json=retire).status_code == 409
    for c in (emp, manager, hr):
        assert c.get(base+"/leave-types").json()[0]["active"] is False
    assert other.get(base+"/leave-types").json() == []
    assert unlinked.get(base+"/leave-types").json() == []
    assert emp.get(preview_url,params=request_data).status_code == 404
    assert emp.post(base+"/requests",json=request_data).status_code == 404
    assert hr.put(base+"/allocations",json=allocation).status_code == 404
    assert emp.get(balance_url).json()[0]["available_days"] == 0
    assert emp.patch(base + f"/requests/{pending.json()['id']}", json={"status": "Cancelled", "expected_version": 1}).status_code == 200
    assert emp.get(balance_url).json()[0]["available_days"] == 1
    assert hr.patch(type_url,json={"active":True,"expected_active":False}).status_code == 200
    assert other.get(base+"/leave-types").json()[0]["active"] is True
    assert emp.get(balance_url).json()[0]["available_days"] == 1
    assert admin.get(base + "/summary").json()["scope"] == "aggregate"
    assert admin.get(base + "/requests").json() == []
    assert hr.put(base + "/reporting", json={"employee_id": employee_id}).status_code == 200
    assert manager.get(base + "/requests").json() == []
    with SessionLocal() as db:
        assert db.query(AttendanceRecord).count() == 1
        assert db.query(LeaveRequest).count() == 2
        assert db.query(AuditLog).filter(AuditLog.module == "Attendance & Leave").count() >= 8
