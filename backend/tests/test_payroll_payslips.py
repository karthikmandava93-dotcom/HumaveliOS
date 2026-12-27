"""V11.6 synthetic salary statements: genuine finalization, PDF content and isolation."""
import os,sys,base64
from pathlib import Path
from datetime import datetime
from hashlib import sha256
from io import BytesIO
import pytest

def test_payslips(tmp_path):
    os.environ["DATABASE_URL"]="sqlite:///"+(tmp_path/"payslips.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL","PEOPLEOS_ADMIN_PASSWORD","PEOPLEOS_MFA_TOTP_SECRET"):os.environ.pop(key,None)
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
    from main import app,hash_password
    from database import SessionLocal
    from models import User,Employee,UserEmployeeLink,PayrollAccessGrant,PayrollFinalization,PayrollPayslip,PayrollPayslipPublication,PayrollPayslipEvent,PayrollEntry,AuditLog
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
    assert len(m.get(root+"/finalizations/"+str(seal["id"])+"/employees").json())==2
    for client in (o,x,u,f,a):
        post(client,root+"/generate",payload,403)
    post(m,root+"/generate",{**payload,"employee_id":999999},404)
    # The source digest must match even after finalization.
    with SessionLocal() as db:
        entry=db.query(PayrollEntry).filter_by(run_id=run["id"],employee_id=emps["owner"]).one()
        entry.employee_name="Tampered source";db.commit()
    post(m,root+"/generate",payload,409)
    with SessionLocal() as db:
        entry=db.query(PayrollEntry).filter_by(run_id=run["id"],employee_id=emps["owner"]).one()
        entry.employee_name="Synthetic owner";db.commit()
    def inject(action,callback):
        seen=[]
        def fail(mapper,connection,target):
            if target.action==action:seen.append(True);raise RuntimeError("synthetic payslip audit failure")
        event.listen(AuditLog,"before_insert",fail)
        try:
            with pytest.raises(RuntimeError,match="synthetic payslip audit failure"):callback()
        finally:event.remove(AuditLog,"before_insert",fail)
        assert seen==[True]
    inject("PAYSLIP_GENERATED",lambda:post(m,root+"/generate",payload))
    with SessionLocal() as db:
        assert db.query(PayrollPayslip).count()==0 and db.query(PayrollPayslipEvent).count()==0
    slip=post(m,root+"/generate",payload);sid=slip["id"];path=root+"/"+str(sid)
    assert slip["status"]=="Generated" and not slip["can_publish"]
    post(m,root+"/generate",payload,409)
    assert o.get(root).json()==[] and o.get(path+"/pdf").status_code==404
    assert x.get(path+"/pdf").status_code==404
    assert f.get(root).json()[0]["can_publish"]
    post(m,path+"/publish",status=403)
    post(o,path+"/publish",status=403)
    preview=m.get(path+"/pdf");assert preview.status_code==200
    original=preview.content
    assert original.startswith(b"%PDF-") and sha256(original).hexdigest()==slip["sha256"]
    assert preview.headers["cache-control"]=="no-store" and preview.headers["x-content-type-options"]=="nosniff"
    reader=PdfReader(BytesIO(original))
    extracted=" ".join(page.extract_text() for page in reader.pages)
    for phrase in ("HumaveliOS","Monthly Salary Statement","Synthetic owner","PS-owner","25000.11","25000.09","0.02","100.01","Not proof of payment"):
        assert phrase in extracted,phrase
    assert "Synthetic other" not in extracted
    with SessionLocal() as db:
        db.get(PayrollPayslip,sid).pdf_bytes=b"tampered";db.commit()
    post(f,path+"/publish",status=409)
    assert m.get(path+"/pdf").status_code==409
    with SessionLocal() as db:
        db.get(PayrollPayslip,sid).pdf_bytes=original;db.commit()
    inject("PAYSLIP_PUBLISHED",lambda:post(f,path+"/publish",status=200))
    with SessionLocal() as db:
        assert db.query(PayrollPayslipPublication).count()==0
    assert o.get(path+"/pdf").status_code==404
    published=post(f,path+"/publish",status=200)
    assert published["status"]=="Published" and published["sha256"]==slip["sha256"]
    post(f,path+"/publish",status=409)
    other=post(m,root+"/generate",{**payload,"employee_id":emps["other"]})
    assert [r["id"] for r in f.get(root+"?status=Published&limit=1").json()]==[sid]
    assert [r["id"] for r in f.get(root+"?status=Generated&year=2026&month=12&limit=1").json()]==[other["id"]]
    assert o.get(root+"?status=Generated").json()==[] and x.get(root+"?status=Generated").json()==[]
    post(f,root+"/"+str(other["id"])+"/publish",status=200)
    assert [v["id"] for v in o.get(root).json()]==[sid]
    assert [v["id"] for v in x.get(root).json()]==[other["id"]]
    assert [r["id"] for r in o.get(root+"?year=2026&month=12&status=Published").json()]==[sid]
    assert x.get(root+"?year=2027").json()==[] and o.get(root+"?month=1").json()==[]
    assert u.get(root+"?status=Published").json()==[]
    assert clients["manager"].get(root+"?status=Published").status_code==403
    for query in ("year=1999","month=13","status=Unknown"):
        assert o.get(root+"?"+query).status_code==422
    assert u.get(root).json()==[] and u.get(path+"/pdf").status_code==404
    assert x.get(path+"/pdf").status_code==404
    assert o.get(root+"/"+str(other["id"])+"/pdf").status_code==404
    inject("PAYSLIP_DOWNLOADED",lambda:o.get(path+"/pdf"))
    assert o.get(path+"/pdf").content==original
    assert o.get(path+"/history").status_code==403 and m.get(path+"/history").status_code==403
    history=a.get(path+"/history");assert history.status_code==200
    assert [e["action"] for e in history.json()]==["Downloaded","Published","Downloaded","Generated"]
    assert a.get(path+"/history").headers["cache-control"]=="no-store"
    with SessionLocal() as db:
        row=db.get(PayrollPayslip,sid)
        assert row.pdf_bytes==original and row.sha256==slip["sha256"]
        assert db.query(PayrollPayslipPublication).filter_by(payslip_id=sid).one().published_by==ids["finalizer"]
        assert all(v.target_id is None and v.before_data is None and v.after_data is None for v in db.query(AuditLog).filter(AuditLog.action.like("PAYSLIP_%")))
        db.query(UserEmployeeLink).filter_by(user_id=ids["owner"]).delete()
        grant=db.query(PayrollAccessGrant).filter_by(user_id=ids["auditor"],capability="payslip.read").one()
        grant.revoked_at=datetime.utcnow();db.commit()
    assert o.get(root).json()==[] and o.get(path+"/pdf").status_code==404
    assert a.get(path+"/history").status_code==403
    for client in clients.values():client.close()
