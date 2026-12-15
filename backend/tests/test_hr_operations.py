"""Isolated synthetic HR Operations lifecycle and authorization regression."""
import os
import sys
from datetime import datetime
from pathlib import Path

def test_operations_scope_lifecycle_and_atomic_audit(tmp_path):
    os.environ["DATABASE_URL"] = "sqlite:///" + (tmp_path / "operations.db").as_posix()
    os.environ.pop("PEOPLEOS_ADMIN_EMAIL", None)
    os.environ.pop("PEOPLEOS_ADMIN_PASSWORD", None)
    os.environ.pop("PEOPLEOS_MFA_TOTP_SECRET", None)
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from main import app, hash_password
    from database import SessionLocal
    from models import User, Employee, UserEmployeeLink, HROperationEvent, HROperationRequest, AuditLog
    from fastapi.testclient import TestClient
    from sqlalchemy import event
    import base64
    password = "Synthetic!Operations9"
    salt = b"synthetic-ops-01"
    ids, emps = {}, {}
    with SessionLocal() as db:
        for role in ("hr", "admin", "manager", "employee", "other"):
            user = User(email=f"ops-{role}@example.com", role="employee" if role=="other" else role,
                        password_hash=hash_password(password,salt), password_salt=base64.urlsafe_b64encode(salt).decode(),is_active=True)
            emp = Employee(employee_id=f"SYN-{role}", full_name=f"Synthetic {role}",email=user.email,
                           department="Operations",designation="Analyst",employment_type="Full-Time",date_of_joining=datetime.utcnow())
            db.add_all([user,emp]); db.flush()
            ids[role],emps[role]=user.id,emp.id
            db.add(UserEmployeeLink(user_id=user.id,employee_id=emp.id))
        db.commit()
    clients={}
    for role in ids:
        c=TestClient(app)
        response=c.post("/auth/login",json={"email":f"ops-{role}@example.com","password":password})
        assert response.status_code==200,response.text
        clients[role]=c
    hr,emp,other,admin,manager=[clients[x] for x in ("hr","employee","other","admin","manager")]
    base="/hr-operations"
    payload={"category":"Documentation","title":"Synthetic certificate","description":"Test only","priority":"Medium"}
    assert TestClient(app).get(base+"/requests").status_code==401
    assert emp.post(base+"/requests",json={**payload,"employee_id":emps["other"]}).status_code==403
    assert emp.post(base+"/requests",json={**payload,"status":"Resolved"}).status_code==422
    created=emp.post(base+"/requests",json=payload)
    assert created.status_code==201,created.text
    rid=created.json()["id"]; path=base+"/requests/"+str(rid)
    assert emp.get(path).json()["version"]==1
    assert len(emp.get(base+"/requests").json())==1
    for c in (other,admin,manager):
        assert c.get(path).status_code==404
        assert c.get(base+"/requests").json()==[]
    assert admin.get(base+"/summary").json()=={"total":1,"by_status":{"Submitted":1},"scope":"aggregate"}
    assert other.get(base+"/summary").json()["total"]==0
    assert manager.patch(path,json={"status":"Assigned","expected_version":1,"assigned_to":ids["hr"]}).status_code==403
    assert hr.patch(path,json={"status":"Resolved","expected_version":1}).status_code==409
    assert hr.patch(path,json={"status":"Assigned","expected_version":1,"assigned_to":ids["employee"]}).status_code==400
    assert hr.patch(path,json={"status":"Assigned","expected_version":1,"assigned_to":ids["hr"]}).status_code==200
    assert hr.patch(path,json={"status":"In Progress","expected_version":1}).status_code==409
    # Simulated audit failure must roll back the corresponding request and event.
    def fail_audit(*args):
        raise RuntimeError("synthetic audit failure")
    event.listen(AuditLog,"before_insert",fail_audit)
    try:
        import pytest
        with pytest.raises(RuntimeError,match="synthetic audit failure"):
            hr.patch(path,json={"status":"In Progress","expected_version":2})
    finally:
        event.remove(AuditLog,"before_insert",fail_audit)
    assert hr.get(path).json()["version"]==2
    with SessionLocal() as db:
        assert db.query(HROperationEvent).filter_by(request_id=rid).count()==2
    for version,status in [(2,"In Progress"),(3,"Resolved"),(4,"Closed")]:
        assert hr.patch(path,json={"status":status,"expected_version":version}).status_code==200
    assert hr.get(path).json()["status"]=="Closed"
    assert hr.patch(path,json={"status":"In Progress","expected_version":5}).status_code==409
    with SessionLocal() as db:
        assert db.query(HROperationRequest).count()==1
        assert db.query(HROperationEvent).filter_by(request_id=rid).count()==5
        assert db.query(AuditLog).filter_by(module="HR Operations",target_id=str(rid)).count()==5
