"""V11.3 synthetic salary configuration and authorization regression."""
import os,sys,base64
from pathlib import Path
from datetime import datetime
import pytest

def test_compensation(tmp_path):
    os.environ["DATABASE_URL"]="sqlite:///"+(tmp_path/"salary.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL","PEOPLEOS_ADMIN_PASSWORD","PEOPLEOS_MFA_TOTP_SECRET"):os.environ.pop(key,None)
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
    from main import app,hash_password
    from database import SessionLocal
    from models import User,Employee,PayrollAccessGrant,SalaryStructureVersion,CompensationEvent,AuditLog
    from fastapi.testclient import TestClient
    from sqlalchemy import event
    password="Synthetic!Salary9";salt=b"synthetic-salary";ids={};employees={}
    with SessionLocal() as db:
        for name,role in (("writer","hr"),("reader","hr"),("admin","admin"),("manager","manager"),("employee","employee")):
            u=User(email=name+"-salary@example.com",role=role,password_hash=hash_password(password,salt),password_salt=base64.urlsafe_b64encode(salt).decode(),is_active=True)
            e=Employee(employee_id="SAL-"+name,full_name=name,email=u.email,department="Test",designation="Analyst",employment_type="Full-Time",date_of_joining=datetime(2025,1,1))
            db.add_all([u,e]);db.flush();ids[name]=u.id;employees[name]=e.id
        for name,grants in (("writer",("compensation.read","compensation.manage","period.manage")),("reader",("compensation.read","period.manage"))):
            for capability in grants:db.add(PayrollAccessGrant(user_id=ids[name],capability=capability,granted_by=ids["admin"]))
        db.commit()
    clients={}
    for name in ids:
        c=TestClient(app);assert c.post("/auth/login",json={"email":name+"-salary@example.com","password":password}).status_code==200
        clients[name]=c
    w=clients["writer"];reader=clients["reader"];root="/payroll/compensation"
    for name in ("admin","manager","employee"):
        for path in ("/components","/structures","/employees","/employees/"+str(employees["employee"])+"/history"):
            assert clients[name].get(root+path).status_code==403
    assert TestClient(app).get(root+"/structures").status_code==401
    def post(path,payload,status=201,c=w):
        res=c.post(path,json=payload);assert res.status_code==status,res.text;return res.json()
    p={"code":"BASE","name":"Basic","kind":"Earning"}
    post(root+"/components",p,403,reader)
    basic=post(root+"/components",p)["id"]
    deduction=post(root+"/components",{"code":"DED","name":"Deduction","kind":"Deduction"})["id"]
    employer=post(root+"/components",{"code":"EMP","name":"Employer","kind":"EmployerContribution"})["id"]
    post(root+"/components",p,409)
    payload={"code":"MONTHLY","name":"Monthly","expected_version":0,"lines":[{"component_id":basic,"amount":"10000.11"},{"component_id":deduction,"amount":"0.01"},{"component_id":employer,"amount":"100.02"}]}
    for bad in (-1,0.11,"1.001","-1","1e3","NaN"):
        post(root+"/structures",{**payload,"lines":[{"component_id":basic,"amount":bad}]},422)
    post(root+"/structures",{**payload,"lines":[payload["lines"][0]]*2},422)
    post(root+"/structures",{**payload,"lines":[{"component_id":basic,"amount":"1"},{"component_id":deduction,"amount":"2"}]},422)
    def fail(*args):raise RuntimeError("synthetic compensation audit failure")
    event.listen(AuditLog,"before_insert",fail)
    try:
        with pytest.raises(RuntimeError,match="synthetic compensation audit failure"):w.post(root+"/structures",json=payload)
    finally:event.remove(AuditLog,"before_insert",fail)
    assert w.get(root+"/structures").json()==[]
    v1=post(root+"/structures",payload)
    assert v1["preview"]=={"monthly_gross":"10000.11","monthly_deductions":"0.01","monthly_employer_contributions":"100.02","estimated_monthly_net":"10000.10","annual_configured_ctc":"121201.56"}
    post(root+"/structures",payload,409)
    v2=post(root+"/structures",{**payload,"expected_version":1})
    assert v2["version"]==2
    path=root+"/employees/"+str(employees["employee"])+"/history"
    post(path,{"structure_id":v1["id"],"effective_from":"2024-12-31"},422)
    post(path,{"structure_id":v1["id"],"effective_from":"2026-01-01"})
    post(path,{"structure_id":v2["id"],"effective_from":"2026-01-01"},409)
    post(path,{"structure_id":v2["id"],"effective_from":"2026-02-01"})
    history=reader.get(path).json()
    assert history[1]["structure"]==v1 and history[1]["effective_until_exclusive"]=="2026-02-01"
    period=post("/payroll/periods",{"year":2026,"month":3})
    post("/payroll/periods/"+str(period["id"])+"/lock",{"expected_version":1},200,reader)
    post(path,{"structure_id":v2["id"],"effective_from":"2026-03-01"},409)
    assert len(reader.get(path).json())==2
    assert reader.get(path).headers["cache-control"]=="no-store"
    with SessionLocal() as db:
        assert db.query(SalaryStructureVersion).count()==2
        assert db.query(CompensationEvent).count()==7
        assert all(a.target_id is None and a.before_data is None and a.after_data is None for a in db.query(AuditLog).filter(AuditLog.action.like("COMPENSATION_%")))
