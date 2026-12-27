"""V11.7 external payment evidence: genuine finalized payroll and restricted decisions."""
import os,sys,base64
from pathlib import Path
from datetime import datetime
from hashlib import sha256
from io import BytesIO
import pytest

def test_disbursement_api(tmp_path, monkeypatch):
    monkeypatch.setenv("HUMAVELIOS_RELEASE_DISBURSEMENTS", "1")
    os.environ["DATABASE_URL"]="sqlite:///"+(tmp_path/"disbursement-api.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL","PEOPLEOS_ADMIN_PASSWORD","PEOPLEOS_MFA_TOTP_SECRET"):os.environ.pop(key,None)
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
    from main import app,hash_password
    from database import SessionLocal
    from models import User,Employee,UserEmployeeLink,PayrollAccessGrant,PayrollFinalization,PayrollPayslip,PayrollPayslipPublication,PayrollPayslipEvent,PayrollEntry,AuditLog,PayrollDisbursement,PayrollDisbursementEvent,PayrollDisbursementGrant
    from fastapi.testclient import TestClient
    from sqlalchemy import event
    from pypdf import PdfReader
    password="Synthetic!Payslip9";salt=b"synthetic-payslip";ids={};emps={}
    with SessionLocal() as db:
        for name,role in (("maker","hr"),("checker","hr"),("finalizer","hr"),("auditor","hr"),("admin","admin"),("manager","manager"),("owner","employee"),("other","employee"),("unlinked","employee")):
            u=User(email=name+"-payslip@example.com",role=role,password_hash=hash_password(password,salt),password_salt=base64.urlsafe_b64encode(salt).decode(),is_active=True)
            db.add(u);db.flush();ids[name]=u.id
        for name in ("owner","other"):
            e=Employee(employee_id="PS-"+name,full_name="Synthetic "+name,email=name+"-worker@example.com",department="Test",designation="Analyst",employment_type="Full-Time",date_of_joining=datetime(2025,1,1),is_active=True)
            db.add(e);db.flush();emps[name]=e.id
            db.add(UserEmployeeLink(user_id=ids[name],employee_id=e.id))
        for name,caps in (("maker",("period.manage","compensation.manage","run.prepare","run.finalize","payslip.read")),("checker",("run.approve",)),("finalizer",("run.finalize","payslip.read")),("auditor",("audit.read","payslip.read")),("manager",("run.prepare","run.finalize","payslip.read"))):
            for cap in ("period.read","compensation.read",*caps):db.add(PayrollAccessGrant(user_id=ids[name],capability=cap,granted_by=ids["admin"]))
        db.commit()
    clients={}
    for name in ids:
        c=TestClient(app)
        assert c.post("/auth/login",json={"email":name+"-payslip@example.com","password":password}).status_code==200
        clients[name]=c
    m,c,f,a,o,x,u=[clients[n] for n in ("maker","checker","finalizer","auditor","owner","other","unlinked")]
    root="/payroll/payslips";gov="/payroll/governance";comp="/payroll/compensation";proc="/payroll/processing"
    def post(client,path,body=None,status=201):
        res=client.post(path,json=body);assert res.status_code==status,res.text;return res.json()
    assert TestClient(app).get(root).status_code==401
    for name in ("admin","manager","checker"):
        assert clients[name].get(root).status_code==403
    assert o.get(root).json()==[] and u.get(root).json()==[]
    assert o.get(root+"/finalizations").status_code==403
    basic=post(m,comp+"/components",{"code":"BASIC","name":"Basic salary","kind":"Earning"})["id"]
    ded=post(m,comp+"/components",{"code":"DED","name":"Configured deduction","kind":"Deduction"})["id"]
    emp=post(m,comp+"/components",{"code":"EMP","name":"Employer contribution","kind":"EmployerContribution"})["id"]
    structure=post(m,comp+"/structures",{"code":"MONTHLY","name":"Monthly","expected_version":0,"lines":[{"component_id":basic,"amount":"25000.11"},{"component_id":ded,"amount":"0.02"},{"component_id":emp,"amount":"100.01"}]})
    for eid in emps.values():post(m,comp+"/employees/"+str(eid)+"/history",{"structure_id":structure["id"],"effective_from":"2026-01-01"})
    p=post(m,"/payroll/periods",{"year":2026,"month":12})
    run=post(m,proc+"/runs",{"period_id":p["id"],"expected_revision":0})
    assert run["status"]=="Calculated"
    payload={"finalization_id":1,"employee_id":emps["owner"]}
    post(m,root+"/generate",payload,404)
    approval=post(m,gov+"/submit",{"run_id":run["id"],"expected_revision":1})
    decision=gov+"/approvals/"+str(approval["id"])+"/decision"
    post(c,decision,{"expected_version":1,"action":"Review"},200)
    post(c,decision,{"expected_version":2,"action":"Approve"},200)
    post(m,root+"/generate",payload,404)
    post(f,decision,{"expected_version":3,"action":"Finalize"},200)
    seal=m.get(root+"/finalizations").json()[0];payload["finalization_id"]=seal["id"]
    pay="/payroll/disbursements"
    with SessionLocal() as db:
        for name,caps in (("maker",("disbursement.read","disbursement.prepare","disbursement.approve")),("checker",("disbursement.read","disbursement.approve")),("auditor",("disbursement.read",))):
            for cap in caps:
                db.add(PayrollDisbursementGrant(user_id=ids[name],capability=cap,granted_by=ids["admin"]))
        entry=db.query(PayrollEntry).filter_by(run_id=run["id"],employee_id=emps["owner"]).one()
        eid=entry.id
        db.commit()
    body={"finalization_id":seal["id"],"entry_id":eid,"amount":"25000.09","method":"BankTransfer","reference":"SYN-001"}
    assert TestClient(app).get(pay).status_code==401
    for client in (o,x,u,f,clients["admin"],clients["manager"]):
        assert client.get(pay).status_code==403
        post(client,pay,body,403)
    assert m.get(pay+"/access").json()["capabilities"]==["disbursement.approve","disbursement.prepare","disbursement.read"]
    assert a.get(pay).json()==[]
    assert a.get(pay).headers["cache-control"]=="no-store"
    post(a,pay,body,403)
    post(m,pay,{**body,"amount":"25000.08"},409)
    post(m,pay,{**body,"amount":"0"},422)
    post(m,pay,{**body,"amount":"25000.091"},422)
    post(m,pay,{**body,"entry_id":999999},404)
    post(m,pay,{**body,"finalization_id":999999},404)
    with SessionLocal() as db:
        db.get(PayrollEntry,eid).employee_name="Tampered"
        db.commit()
    post(m,pay,body,409)
    with SessionLocal() as db:
        db.get(PayrollEntry,eid).employee_name="Synthetic owner"
        db.commit()
    def inject(action,callback):
        seen=[]
        def fail(mapper,connection,target):
            if target.action==action:
                seen.append(True)
                raise RuntimeError("synthetic disbursement audit failure")
        event.listen(AuditLog,"before_insert",fail)
        try:
            with pytest.raises(RuntimeError,match="synthetic disbursement audit failure"):
                callback()
        finally:
            event.remove(AuditLog,"before_insert",fail)
        assert seen==[True]
    inject("DISBURSEMENT_RECORDED",lambda:post(m,pay,body))
    assert m.get(pay).json()==[]
    with SessionLocal() as db:
        assert db.query(PayrollDisbursementEvent).count()==0
    rec=post(m,pay,body)
    assert rec["amount"]=="25000.09" and rec["status"]=="Pending"
    dp=pay+"/"+str(rec["id"])+"/decision"
    post(m,pay,{**body,"reference":"SYN-002"},409)
    post(m,dp,{"expected_version":1,"action":"Processing"},403)
    post(a,dp,{"expected_version":1,"action":"Processing"},403)
    post(c,dp,{"expected_version":1,"action":"Paid"},422)
    processing=post(c,dp,{"expected_version":1,"action":"Processing"},200)
    assert processing["version"]==2
    post(c,dp,{"expected_version":1,"action":"Failed"},409)
    inject("DISBURSEMENT_FAILED",lambda:post(c,dp,{"expected_version":2,"action":"Failed"},200))
    assert m.get(pay).json()[0]["status"]=="Processing"
    post(c,dp,{"expected_version":2,"action":"Failed"},200)
    post(m,pay,{**body,"reference":"syn-001"},409)
    retry=post(m,pay,{**body,"reference":"SYN-002"})
    assert retry["attempt"]==2
    rp=pay+"/"+str(retry["id"])+"/decision"
    from datetime import date
    paid=post(c,rp,{"expected_version":1,"action":"Paid","payment_date":date.today().isoformat()},200)
    assert paid["status"]=="Paid"
    post(c,rp,{"expected_version":2,"action":"Failed"},409)
    post(m,pay,{**body,"reference":"SYN-003"},409)
    with SessionLocal() as db:
        assert db.query(PayrollDisbursement).count()==2
        assert db.query(PayrollDisbursementEvent).count()==5
        assert all(v.target_id is None and v.before_data is None and v.after_data is None for v in db.query(AuditLog).filter(AuditLog.action.like("DISBURSEMENT_%")))
        db.query(PayrollDisbursementGrant).filter_by(user_id=ids["auditor"]).one().revoked_at=datetime.utcnow()
        db.commit()
    assert a.get(pay).status_code==403
    # A second worker remains unpaid; use a fresh period for a true two-row batch.
    period2=post(m,"/payroll/periods",{"year":2027,"month":1})
    run2=post(m,proc+"/runs",{"period_id":period2["id"],"expected_revision":0})
    approval2=post(m,gov+"/submit",{"run_id":run2["id"],"expected_revision":1})
    d2=gov+"/approvals/"+str(approval2["id"])+"/decision"
    post(c,d2,{"expected_version":1,"action":"Review"},200)
    post(c,d2,{"expected_version":2,"action":"Approve"},200)
    post(f,d2,{"expected_version":3,"action":"Finalize"},200)
    with SessionLocal() as db:
        seal2=db.query(PayrollFinalization).filter_by(run_id=run2["id"]).one().id
        entries=db.query(PayrollEntry).filter_by(run_id=run2["id"]).order_by(PayrollEntry.id).all()
        assert len(entries)==2
        batch=[{"finalization_id":seal2,"entry_id":e.id,"amount":format(e.net,".2f"),"method":"BankTransfer","reference":"BATCH-"+str(i)} for i,e in enumerate(entries)]
    bulk=pay+"/bulk"
    post(c,bulk,{"records":batch},403)
    post(m,bulk,{"records":[]},422)
    post(m,bulk,{"records":batch*26},422)
    post(m,bulk,{"records":[batch[0],{**batch[1],"reference":batch[0]["reference"].lower()}]},409)
    post(m,bulk,{"records":[batch[0],{**batch[1],"entry_id":batch[0]["entry_id"]}]},409)
    post(m,bulk,{"records":[batch[0],{**batch[1],"finalization_id":seal["id"]}]},422)
    error=post(m,bulk,{"records":[batch[0],{**batch[1],"amount":"0"}]},422)
    assert error["detail"]["row"]==2
    with SessionLocal() as db:
        assert db.query(PayrollDisbursement).count()==2
        assert db.query(PayrollDisbursementEvent).count()==5
    observed=[]
    def fail_second(mapper,connection,target):
        if target.action=="DISBURSEMENT_RECORDED":
            observed.append(True)
            if len(observed)==2:raise RuntimeError("synthetic second batch audit failure")
    event.listen(AuditLog,"before_insert",fail_second)
    try:
        with pytest.raises(RuntimeError,match="synthetic second batch audit failure"):
            m.post(bulk,json={"records":batch})
    finally:event.remove(AuditLog,"before_insert",fail_second)
    assert len(observed)==2
    with SessionLocal() as db:
        assert db.query(PayrollDisbursement).count()==2
        assert db.query(PayrollDisbursementEvent).count()==5
    saved=post(m,bulk,{"records":batch})
    assert saved["count"]==2 and all(v["status"]=="Pending" for v in saved["records"])
    post(m,bulk,{"records":batch},409)
    with SessionLocal() as db:
        assert db.query(PayrollDisbursement).count()==4
        assert db.query(PayrollDisbursementEvent).count()==7
    with SessionLocal() as db:
        db.add(PayrollDisbursementGrant(user_id=ids["maker"],capability="disbursement.reconcile",granted_by=ids["admin"]))
        db.commit()
    reconciliation=pay+"/finalizations/"+str(seal["id"])+"/reconciliation"
    assert c.get(reconciliation).status_code==403
    report=m.get(reconciliation)
    assert report.status_code==200,report.text
    data=report.json()
    assert data["payable"]=="50000.18" and data["verified_paid"]=="25000.09" and data["outstanding"]=="25000.09"
    assert data["statuses"]["Paid"]["count"]==1 and data["statuses"]["Unrecorded"]["count"]==1
    report2=m.get(pay+"/finalizations/"+str(seal2)+"/reconciliation").json()
    assert report2["verified_paid"]=="0.00" and report2["statuses"]["Pending"]["count"]==2
    history=pay+"/finalizations/"+str(seal["id"])+"/entries/"+str(eid)+"/history"
    assert c.get(history).status_code==403
    assert [v["action"] for v in m.get(history).json()]==["Paid","Recorded","Failed","Processing","Recorded"]
    assert m.get(pay+"/finalizations/"+str(seal2)+"/entries/"+str(eid)+"/history").status_code==404
    # Personal payment visibility: only the linked worker's verified paid evidence.
    personal=o.get(pay+"/mine")
    assert personal.status_code==200,personal.text
    assert personal.headers["cache-control"]=="no-store"
    assert len(personal.json())==1
    assert personal.json()[0]=={"id":retry["id"],"year":2026,"month":12,
        "amount":"25000.09","currency":"INR","status":"Paid",
        "payment_date":paid["payment_date"],"method":"BankTransfer"}
    assert x.get(pay+"/mine").json()==[] and u.get(pay+"/mine").json()==[]
    assert m.get(pay+"/mine").status_code==403
    assert TestClient(app).get(pay+"/mine").status_code==401
    # Disabled by default, including for previously authorized staff and workers.
    monkeypatch.delenv("HUMAVELIOS_RELEASE_DISBURSEMENTS")
    assert m.get("/payroll/release-availability").json()=={"disbursements":False}
    assert TestClient(app).get("/payroll/release-availability").status_code==401
    for client in (m,c,o):
        for endpoint in (pay,pay+"/access",pay+"/mine",pay+"/finalizations",
                         pay+"/finalizations/"+str(seal["id"])+"/entries",reconciliation,history):
            assert client.get(endpoint).status_code==403
    post(m,pay,{**body,"reference":"DISABLED"},403)
    post(m,bulk,{"records":batch},403)
    post(c,rp,{"expected_version":2,"action":"Failed"},403)
    assert m.get("/payroll/periods").status_code==200
    assert o.get(root).status_code==200
    with SessionLocal() as db:
        assert db.query(PayrollDisbursement).count()==4
        assert db.query(PayrollDisbursementEvent).count()==7
    monkeypatch.setenv("HUMAVELIOS_RELEASE_DISBURSEMENTS","1")
    assert m.get("/payroll/release-availability").json()=={"disbursements":True}
    assert len(o.get(pay+"/mine").json())==1
    # Verify another genuine payment for the same worker, with a distinct period.
    with SessionLocal() as db:
        owner_entry=db.query(PayrollEntry).filter_by(run_id=run2["id"],employee_id=emps["owner"]).one().id
    owner_record=next(record for record in saved["records"] if record["entry_id"]==owner_entry)
    post(c,pay+"/"+str(owner_record["id"])+"/decision",{"expected_version":1,"action":"Paid","payment_date":date.today().isoformat()},200)
    assert [(r["year"],r["month"]) for r in o.get(pay+"/mine").json()]==[(2027,1),(2026,12)]
    assert o.get(pay+"/mine?year=2026&month=12&limit=1").json()==personal.json()
    assert o.get(pay+"/mine?year=2026&month=12&offset=1&limit=1").json()==[]
    assert o.get(pay+"/mine?month=1").json()[0]["id"]==owner_record["id"]
    assert o.get(pay+"/mine?year=2027&month=12").json()==[]
    for q in ("year=1999","year=2101","month=0","month=13","month=bad"):
        assert o.get(pay+"/mine?"+q).status_code==422
    assert x.get(pay+"/mine?year=2027&month=1").json()==[]
    assert m.get(pay+"/mine?year=2026").status_code==403
    for client in clients.values():client.close()
