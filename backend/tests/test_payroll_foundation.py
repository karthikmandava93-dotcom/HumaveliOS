"""Synthetic V11.2 authorization, ownership and atomic period lifecycle."""
import os
import sys
import base64
from pathlib import Path
from datetime import datetime

def test_payroll_foundation(tmp_path):
    os.environ["DATABASE_URL"]="sqlite:///"+(tmp_path/"payroll.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL","PEOPLEOS_ADMIN_PASSWORD","PEOPLEOS_MFA_TOTP_SECRET"):
        os.environ.pop(key,None)
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
    from main import app, hash_password
    from database import SessionLocal
    from models import User, Employee, UserEmployeeLink, PayrollAccessGrant, PayrollPeriod, PayrollEvent, AuditLog
    from fastapi.testclient import TestClient
    from sqlalchemy import event
    import pytest
    password="Synthetic!Payroll9"
    salt=b"synthetic-pay-01"
    ids={}
    with SessionLocal() as db:
        for name,role in (("maker","hr"),("reviewer","hr"),("ordinary","hr"),("admin","admin"),("manager","manager"),("employee","employee"),("unlinked","employee")):
            u=User(email=f"pay-{name}@example.com",role=role,password_hash=hash_password(password,salt),password_salt=base64.urlsafe_b64encode(salt).decode(),is_active=True)
            e=Employee(employee_id="PAY-"+name,full_name="Synthetic "+name,email=u.email,department="Test",designation="Analyst",employment_type="Full-Time",date_of_joining=datetime.utcnow())
            db.add_all([u,e]);db.flush()
            ids[name]=(u.id,e.id)
            if name!="unlinked":db.add(UserEmployeeLink(user_id=u.id,employee_id=e.id))
        for name in ("maker","reviewer","manager"):
            for capability in ("period.read","period.manage"):
                db.add(PayrollAccessGrant(user_id=ids[name][0],capability=capability,granted_by=ids["admin"][0]))
        db.commit()
    clients={}
    for name in ids:
        c=TestClient(app)
        result=c.post("/auth/login",json={"email":f"pay-{name}@example.com","password":password})
        assert result.status_code==200,result.text
        clients[name]=c
    base="/payroll"
    assert TestClient(app).get(base+"/access").status_code==401
    payload={"year":2026,"month":12,"currency":"INR"}
    for name in ("ordinary","admin","manager","employee","unlinked"):
        c=clients[name]
        assert c.get(base+"/access").json()["capabilities"]==[]
        assert c.get(base+"/periods").status_code==403
        assert c.post(base+"/periods",json=payload).status_code==403
    assert clients["unlinked"].get(base+"/access").json()["own_employee_id"] is None
    assert clients["employee"].get(base+"/access").json()["own_employee_id"]==ids["employee"][1]
    maker,reviewer=clients["maker"],clients["reviewer"]
    assert maker.get(base+"/periods").json()==[]
    assert maker.get(base+"/access").headers["cache-control"]=="no-store"
    for bad in ({**payload,"month":13},{**payload,"currency":"USD"},{**payload,"year":"2026"},{**payload,"status":"Locked"}):
        assert maker.post(base+"/periods",json=bad).status_code==422
    def fail_audit(*args):
        raise RuntimeError("synthetic payroll audit failure")
    event.listen(AuditLog,"before_insert",fail_audit)
    try:
        with pytest.raises(RuntimeError,match="synthetic payroll audit failure"):
            maker.post(base+"/periods",json=payload)
    finally:
        event.remove(AuditLog,"before_insert",fail_audit)
    assert maker.get(base+"/periods").json()==[]
    response=maker.post(base+"/periods",json=payload)
    assert response.status_code==201,response.text
    row=response.json()
    assert row["status"]=="Open" and row["version"]==1
    assert maker.post(base+"/periods",json=payload).status_code==409
    path=base+"/periods/"+str(row["id"])+"/lock"
    assert maker.post(path,json={"expected_version":1}).status_code==403
    assert reviewer.post(path,json={"expected_version":2}).status_code==409
    event.listen(AuditLog,"before_insert",fail_audit)
    try:
        with pytest.raises(RuntimeError,match="synthetic payroll audit failure"):
            reviewer.post(path,json={"expected_version":1})
    finally:
        event.remove(AuditLog,"before_insert",fail_audit)
    assert maker.get(base+"/periods").json()[0]["version"]==1
    locked=reviewer.post(path,json={"expected_version":1})
    assert locked.status_code==200 and locked.json()["status"]=="Locked"
    assert reviewer.post(path,json={"expected_version":2}).status_code==409
    with SessionLocal() as db:
        assert db.query(PayrollPeriod).count()==1
        assert db.query(PayrollEvent).count()==2
        audit=db.query(AuditLog).filter_by(module="Payroll").all()
        assert len(audit)==2
        assert all(a.before_data is None and a.after_data is None for a in audit)
        for g in db.query(PayrollAccessGrant).filter_by(user_id=ids["maker"][0]):
            g.revoked_at=datetime.utcnow()
        db.commit()
    assert maker.get(base+"/periods").status_code==403
