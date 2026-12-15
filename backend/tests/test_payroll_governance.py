"""V11.5 synthetic payroll governance acceptance and transaction rollback."""
import os,sys,base64
from pathlib import Path
from datetime import datetime
import pytest

def test_governance(tmp_path):
    os.environ["DATABASE_URL"]="sqlite:///"+(tmp_path/"governance.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL","PEOPLEOS_ADMIN_PASSWORD","PEOPLEOS_MFA_TOTP_SECRET"):os.environ.pop(key,None)
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
    from main import app,hash_password
    from database import SessionLocal
    from models import User,Employee,PayrollAccessGrant,PayrollApproval,PayrollApprovalEvent,PayrollFinalization,PayrollPeriod,PayrollEvent,AuditLog
    from fastapi.testclient import TestClient
    from sqlalchemy import event
    password="Synthetic!Governance9";salt=b"synthetic-governance";ids={}
    with SessionLocal() as db:
        for name,role in (("maker","hr"),("checker","hr"),("finalizer","hr"),("auditor","hr"),("admin","admin"),("manager","manager"),("employee","employee")):
            u=User(email=name+"-governance@example.com",role=role,password_hash=hash_password(password,salt),password_salt=base64.urlsafe_b64encode(salt).decode(),is_active=True)
            db.add(u);db.flush();ids[name]=u.id
        e=Employee(employee_id="GOV-1",full_name="Synthetic payroll employee",email="gov-worker@example.com",department="Test",designation="Analyst",employment_type="Full-Time",date_of_joining=datetime(2025,1,1),is_active=True)
        db.add(e);db.flush();eid=e.id
        for name,caps in (("maker",("run.prepare","run.approve","run.finalize","period.manage","compensation.manage")),("checker",("run.approve","run.finalize","period.manage")),("finalizer",("run.finalize",)),("auditor",("audit.read",)),("manager",("run.approve","run.finalize"))):
            for cap in ("period.read","compensation.read",*caps):
                db.add(PayrollAccessGrant(user_id=ids[name],capability=cap,granted_by=ids["admin"]))
        db.commit()
    clients={}
    for name in ids:
        c=TestClient(app)
        assert c.post("/auth/login",json={"email":name+"-governance@example.com","password":password}).status_code==200
        clients[name]=c
    m=clients["maker"];c=clients["checker"];f=clients["finalizer"];a=clients["auditor"]
    gov="/payroll/governance";proc="/payroll/processing";comp="/payroll/compensation"
    def post(client,path,body,status=201):
        response=client.post(path,json=body)
        assert response.status_code==status,response.text
        return response.json()
    assert TestClient(app).get(gov+"/queue").status_code==401
    for name in ("admin","manager","employee"):
        assert clients[name].get(gov+"/queue").status_code==403
        post(clients[name],gov+"/submit",{"run_id":1,"expected_revision":1},403)
    p=post(m,"/payroll/periods",{"year":2026,"month":12});pid=p["id"]
    def calc(revision):return post(m,proc+"/runs",{"period_id":pid,"expected_revision":revision})
    def submit(run,status=201,client=m):return post(client,gov+"/submit",{"run_id":run["id"],"expected_revision":run["revision"]},status)
    blocked=calc(0);assert blocked["status"]=="Blocked";submit(blocked,409)
    basic=post(m,comp+"/components",{"code":"BASIC","name":"Basic","kind":"Earning"})["id"]
    deduction=post(m,comp+"/components",{"code":"DED","name":"Deduction","kind":"Deduction"})["id"]
    structure=post(m,comp+"/structures",{"code":"MONTHLY","name":"Monthly","expected_version":0,"lines":[{"component_id":basic,"amount":"25000.11"},{"component_id":deduction,"amount":"0.02"}]})
    post(m,comp+"/employees/"+str(eid)+"/history",{"structure_id":structure["id"],"effective_from":"2026-01-01"})
    r2=calc(1);assert r2["net"]=="25000.09"
    adj={"period_id":pid,"employee_id":eid,"reference":"BONUS_GOV","category":"Bonus","amount":"0.03"}
    post(m,proc+"/adjustments",adj)
    submit(r2,409)
    r3=calc(2);assert r3["net"]=="25000.12"
    assert c.get(gov+"/queue").json()["available"]==[]
    submit(r3,403,c)
    row=submit(r3);aid=row["id"];path=gov+"/approvals/"+str(aid)
    def decide(client,path,version,action,status=200,reason=None):
        body={"expected_version":version,"action":action}
        if reason is not None:body["reason"]=reason
        return post(client,path+"/decision",body,status)
    submit(r3,409)
    decide(m,path,1,"Review",403)
    decide(f,path,1,"Finalize",409)
    post(m,proc+"/runs",{"period_id":pid,"expected_revision":3},409)
    post(m,proc+"/adjustments",{**adj,"reference":"BONUS_GOV2"},409)
    post(c,"/payroll/periods/"+str(pid)+"/lock",{"expected_version":1},409)
    assert c.get(path+"/history").status_code==403
    assert a.get(path+"/history").headers["cache-control"]=="no-store"
    decide(c,path,1,"Reject",422)
    rejected=decide(c,path,1,"Reject",reason="Synthetic correction required")
    assert rejected["status"]=="Rejected" and rejected["version"]==2
    submit(r3,409)
    saved=c.get(path+"/entries").json()
    r4=calc(3);row=submit(r4);path2=gov+"/approvals/"+str(row["id"])
    assert c.get(path+"/entries").json()==saved
    decide(c,path2,1,"Approve",409)
    review=decide(c,path2,1,"Review");assert review["status"]=="UnderReview"
    decide(c,path2,1,"Approve",409)
    approved=decide(c,path2,2,"Approve");assert approved["status"]=="Approved"
    decide(c,path2,3,"Finalize",403)
    decide(m,path2,3,"Finalize",403)
    # External employee changes invalidate the exact approved snapshot.
    with SessionLocal() as db:
        e=db.get(Employee,eid);e.full_name="Changed synthetic name";db.commit()
    decide(f,path2,3,"Finalize",409)
    with SessionLocal() as db:
        e=db.get(Employee,eid);e.full_name="Synthetic payroll employee";db.commit()
    injected=[]
    def fail(mapper,connection,target):
        if target.action=="PAYROLL_GOV_FINALIZE":
            injected.append(True);raise RuntimeError("synthetic governance audit failure")
    event.listen(AuditLog,"before_insert",fail)
    try:
        with pytest.raises(RuntimeError,match="synthetic governance audit failure"):
            decide(f,path2,3,"Finalize")
    finally:event.remove(AuditLog,"before_insert",fail)
    assert injected==[True]
    with SessionLocal() as db:
        assert db.query(PayrollFinalization).count()==0
        assert db.get(PayrollPeriod,pid).status=="Open"
        assert db.get(PayrollApproval,row["id"]).status=="Approved"
        assert db.get(PayrollApproval,row["id"]).version==3
        assert db.query(PayrollApprovalEvent).filter_by(approval_id=row["id"]).count()==3
    final=decide(f,path2,3,"Finalize");assert final["status"]=="Finalized" and final["version"]==4
    decide(f,path2,4,"Finalize",409)
    decide(c,path2,4,"Reject",409,reason="No reversal")
    post(m,proc+"/runs",{"period_id":pid,"expected_revision":4},409)
    assert [x["action"] for x in a.get(path2+"/history").json()]==["Submit","Review","Approve","Finalize"]
    with SessionLocal() as db:
        seal=db.query(PayrollFinalization).one()
        assert seal.finalized_by==ids["finalizer"] and seal.run_id==r4["id"]
        assert seal.snapshot_digest==db.get(PayrollApproval,row["id"]).snapshot_digest
        assert db.get(PayrollPeriod,pid).status=="Locked" and db.get(PayrollPeriod,pid).version==2
        assert db.query(PayrollEvent).filter_by(period_id=pid,action="PERIOD_FINALIZED").count()==1
        assert all(x.target_id is None and x.before_data is None and x.after_data is None and "Synthetic correction" not in str(x.details) for x in db.query(AuditLog).filter(AuditLog.action.like("PAYROLL_GOV_%")))
        grant=db.query(PayrollAccessGrant).filter_by(user_id=ids["auditor"],capability="audit.read").one()
        grant.revoked_at=datetime.utcnow();db.commit()
    assert a.get(path2+"/history").status_code==403
    for client in clients.values():client.close()
