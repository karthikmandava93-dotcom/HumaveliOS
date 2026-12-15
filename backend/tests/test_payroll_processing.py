"""V11.4 isolated synthetic payroll processing acceptance."""
import os,sys,base64
from pathlib import Path
from datetime import datetime
import pytest

def test_processing(tmp_path):
    os.environ["DATABASE_URL"]="sqlite:///"+(tmp_path/"processing.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL","PEOPLEOS_ADMIN_PASSWORD","PEOPLEOS_MFA_TOTP_SECRET"):os.environ.pop(key,None)
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
    from main import app,hash_password
    from database import SessionLocal
    from models import User,Employee,EmployeeLifecycle,PayrollAccessGrant,EmployeeCompensation,PayrollRun,PayrollEntry,PayrollEntryLine,PayrollRunEvent,AuditLog
    from fastapi.testclient import TestClient
    from sqlalchemy import event
    from datetime import date
    password="Synthetic!Processing9";salt=b"synthetic-processing";ids={};emps={}
    with SessionLocal() as db:
        for name,role in (("writer","hr"),("reader","hr"),("admin","admin"),("manager","manager"),("employee","employee")):
            u=User(email=name+"-processing@example.com",role=role,password_hash=hash_password(password,salt),password_salt=base64.urlsafe_b64encode(salt).decode(),is_active=True)
            db.add(u);db.flush();ids[name]=u.id
        for name,joined,active in (("ready",datetime(2025,1,1),True),("missing",datetime(2025,1,1),True),("partial",datetime(2026,12,15),True),("future",datetime(2027,1,1),True),("inactive",datetime(2025,1,1),False),("exited",datetime(2025,1,1),False),("revision",datetime(2025,1,1),True)):
            e=Employee(employee_id="RUN-"+name,full_name=name,email=name+"-worker@example.com",department="Test",designation="Analyst",employment_type="Full-Time",date_of_joining=joined,is_active=active)
            db.add(e);db.flush();emps[name]=e.id
        db.add(EmployeeLifecycle(employee_id=emps["exited"],exit_date=datetime(2026,11,30)))
        for name,grants in (("writer",("period.read","period.manage","compensation.read","compensation.manage","run.prepare")),("reader",("period.read","period.manage","compensation.read","run.prepare")),("manager",("period.read","compensation.read","run.prepare"))):
            for cap in grants:db.add(PayrollAccessGrant(user_id=ids[name],capability=cap,granted_by=ids["admin"]))
        db.commit()
    clients={}
    for name in ids:
        c=TestClient(app);assert c.post("/auth/login",json={"email":name+"-processing@example.com","password":password}).status_code==200
        clients[name]=c
    w=clients["writer"];reader=clients["reader"];root="/payroll/processing";salary="/payroll/compensation"
    def post(path,payload=None,status=201,c=w):
        res=c.post(path,json=payload);assert res.status_code==status,res.text;return res.json()
    assert TestClient(app).get(root+"/runs").status_code==401
    for name in ("admin","manager","employee"):
        assert clients[name].get(root+"/runs").status_code==403
        post(root+"/runs",{"period_id":1,"expected_revision":0},403,clients[name])
    basic=post(salary+"/components",{"code":"BASE","name":"Basic","kind":"Earning"})["id"]
    ded=post(salary+"/components",{"code":"DED","name":"Deduction","kind":"Deduction"})["id"]
    employer=post(salary+"/components",{"code":"EMP","name":"Employer","kind":"EmployerContribution"})["id"]
    structure=post(salary+"/structures",{"code":"MONTHLY","name":"Monthly","expected_version":0,"lines":[{"component_id":basic,"amount":"10000.11"},{"component_id":ded,"amount":"0.01"},{"component_id":employer,"amount":"100.02"}]})
    for name in ("ready","revision"):
        post(salary+"/employees/"+str(emps[name])+"/history",{"structure_id":structure["id"],"effective_from":"2026-01-01"})
    post(salary+"/employees/"+str(emps["revision"])+"/history",{"structure_id":structure["id"],"effective_from":"2026-12-15"})
    p=post("/payroll/periods",{"year":2026,"month":12})
    pid=p["id"];prefix=root+"/periods/"+str(pid)
    people=w.get(prefix+"/candidates").json()
    assert {e["id"] for e in people}=={emps[n] for n in ("ready","missing","partial","inactive","revision")}
    adjustment={"period_id":pid,"employee_id":emps["ready"],"reference":"BONUS1","category":"Bonus","amount":"0.02"}
    post(root+"/adjustments",adjustment,403,reader)
    post(root+"/adjustments",{**adjustment,"amount":"0"},422)
    post(root+"/adjustments",{**adjustment,"amount":0.02},422)
    post(root+"/adjustments",{**adjustment,"employee_id":emps["partial"]},422)
    a=post(root+"/adjustments",adjustment)
    post(root+"/adjustments",adjustment,409)
    payload={"period_id":pid,"expected_revision":0}
    def fail(mapper,connection,target):
        if target.action=="PAYROLL_RUN_CALCULATED":raise RuntimeError("synthetic run audit failure")
    event.listen(AuditLog,"before_insert",fail)
    try:
        with pytest.raises(RuntimeError,match="synthetic run audit failure"):w.post(root+"/runs",json=payload)
    finally:event.remove(AuditLog,"before_insert",fail)
    with SessionLocal() as db:
        assert db.query(PayrollRun).count()==db.query(PayrollEntry).count()==db.query(PayrollEntryLine).count()==0
    v1=post(root+"/runs",payload,c=reader)
    assert v1["status"]=="Blocked" and v1["candidate_count"]==5 and v1["calculated_count"]==1 and v1["blocked_count"]==4
    assert (v1["gross"],v1["deductions"],v1["employer"],v1["net"])==("10000.13","0.01","100.02","10000.12")
    path=root+"/runs/"+str(v1["id"])+"/entries"
    rows=w.get(path).json()
    assert {x["issue"] for x in rows if x["status"]=="Blocked"}=={"MISSING_COMPENSATION","PARTIAL_MONTH_REVIEW","INACTIVE_EMPLOYEE_REVIEW","MID_MONTH_REVISION_REVIEW"}
    assert all(x["net"] is None for x in rows if x["status"]=="Blocked")
    ready=next(x for x in rows if x["employee_id"]==emps["ready"])
    linepath=path+"/"+str(ready["id"])+"/lines";lines=w.get(linepath).json()
    assert any(x["source"]=="Adjustment" and x["amount"]=="0.02" for x in lines)
    assert len(w.get(path+"?limit=1").json())==1
    assert w.get(path).headers["cache-control"]=="no-store"
    post(root+"/runs",payload,409)
    post(root+"/adjustments/"+str(a["id"])+"/void",status=403,c=reader)
    post(root+"/adjustments/"+str(a["id"])+"/void",status=200)
    post(root+"/adjustments/"+str(a["id"])+"/void",status=409)
    v2=post(root+"/runs",{**payload,"expected_revision":1})
    assert v2["net"]=="10000.10" and v2["revision"]==2
    assert w.get(path).json()==rows and w.get(linepath).json()==lines
    assert w.get(root+"/runs/"+str(v2["id"])+"/entries/"+str(ready["id"])+"/lines").status_code==404
    post("/payroll/periods/"+str(pid)+"/lock",{"expected_version":1},200,reader)
    post(root+"/runs",{**payload,"expected_revision":2},409)
    post(root+"/adjustments",{**adjustment,"reference":"BONUS2"},409)
    with SessionLocal() as db:
        assert db.query(PayrollRun).count()==2
        assert db.query(PayrollRunEvent).count()==4
        assert all(a.target_id is None and a.before_data is None and a.after_data is None for a in db.query(AuditLog).filter(AuditLog.action.like("PAYROLL_RUN_%")))
        grant=db.query(PayrollAccessGrant).filter_by(user_id=ids["reader"],capability="run.prepare").one()
        grant.revoked_at=datetime.utcnow();db.commit()
    assert reader.get(root+"/runs").status_code==403
