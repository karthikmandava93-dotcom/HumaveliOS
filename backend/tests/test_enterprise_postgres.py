"""Disposable PostgreSQL only: concurrent API decisions and rollback across HR Operations."""
import os,sys,base64
from pathlib import Path
from datetime import datetime,timedelta,date,timezone
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
import pytest
from sqlalchemy.engine import make_url

def test_postgres_operations(tmp_path):
    url=os.getenv("HUMAVELIOS_OPERATIONS_TEST_URL")
    if not url:pytest.skip("Dedicated PostgreSQL CI service required")
    parsed=make_url(url)
    assert parsed.get_backend_name()=="postgresql" and parsed.host in ("127.0.0.1","localhost","::1")
    assert parsed.database=="humavelios_operations_test"
    os.environ["DATABASE_URL"]=url
    for key in ("PEOPLEOS_ADMIN_EMAIL","PEOPLEOS_ADMIN_PASSWORD","PEOPLEOS_MFA_TOTP_SECRET"):os.environ.pop(key,None)
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
    from sqlalchemy import create_engine,inspect,event,select
    probe=create_engine(url)
    assert not inspect(probe).get_table_names(),"Requires fresh disposable database"
    probe.dispose()
    from main import app,hash_password
    from database import SessionLocal,engine
    from models import User,Employee,UserEmployeeLink,AuditLog,HRWorkEvent,HROffboardingEvent,HROperationEvent,HRDocumentEvent,HROperationRequest
    from fastapi.testclient import TestClient
    ids={};emps={};password="Synthetic!Enterprise9";salt=b"synthetic-enterprise"
    with SessionLocal() as db:
        for name,role in (("author","hr"),("reviewer","hr"),("owner","employee"),("other","employee"),("manager","manager"),("admin","admin")):
            u=User(email=name+"-qa@example.com",role=role,password_hash=hash_password(password,salt),password_salt=base64.urlsafe_b64encode(salt).decode(),is_active=True)
            e=Employee(employee_id="QA-"+name,full_name="Synthetic "+name,email=u.email,department="Operations",designation="Analyst",employment_type="Full-Time",date_of_joining=datetime.utcnow()-timedelta(days=365))
            db.add_all([u,e]);db.flush();ids[name]=u.id;emps[name]=e.id;db.add(UserEmployeeLink(user_id=u.id,employee_id=e.id))
        db.commit()
    def login(name):
        c=TestClient(app)
        res=c.post("/auth/login",json={"email":name+"-qa@example.com","password":password})
        assert res.status_code==200,res.text
        return c
    a,b,o,x,m,admin=[login(n) for n in ("author","reviewer","owner","other","manager","admin")]
    def post(c,path,body,expected=200):
        res=c.post(path,json=body);assert res.status_code==expected,res.text
        return res.json()
    def race(path,body,client1,client2,method="post"):
        barrier=Barrier(2)
        def run(c):
            barrier.wait(timeout=10)
            return getattr(c,method)(path,json=body).status_code
        with ThreadPoolExecutor(max_workers=2) as pool:
            f=pool.submit(run,client1);g=pool.submit(run,client2)
            return sorted([f.result(timeout=30),g.result(timeout=30)])
    root="/hr-operations/requests"
    h=post(o,root,{"title":"Synthetic request","description":"PRIVATE_HELP","category":"General","priority":"High"},201)
    hp=root+"/"+str(h["id"])
    assert race(hp,{"expected_version":1,"status":"Assigned","assigned_to":ids["reviewer"]},a,b,"patch")==[200,409]
    post(a,hp+"/comments",{"expected_version":2,"body":"PRIVATE_NOTE","visibility":"internal"},201)
    assert "PRIVATE_NOTE" not in o.get(hp+"/comments").text
    assert "INTERNAL_COMMENT" not in o.get(hp).text
    # Duplicate case creation protected by database uniqueness, even without application pre-check.
    exitroot="/hr-offboarding/cases"
    ep={"employee_id":emps["owner"],"separation_type":"Resignation","notice_date":(date.today()-timedelta(days=30)).isoformat(),"last_day":date.today().isoformat()}
    assert race(exitroot,ep,a,b)==[201,409]
    case=a.get(exitroot).json()[0];cp=exitroot+"/"+str(case["id"])
    post(o,cp+"/feedback",{"expected_version":1,"body":"PRIVATE_EXIT"})
    assert "PRIVATE_EXIT" not in o.get(cp).text
    for item in a.get(cp).json()["clearances"]:
        post(a,cp+"/clearances/"+str(item["id"])+"/confirm",{"expected_version":a.get(cp).json()["version"],"status":"Confirmed","evidence":"Synthetic attestation"})
    for title in ("Relieving Letter","Experience Certificate"):
        t=post(a,"/hr-documents/templates",{"name":title,"body":"$employee_name worked with $organization."},201)
        d=post(a,"/hr-documents",{"employee_id":emps["owner"],"template_id":t["id"],"organization":"Synthetic Company"},201)
        dp="/hr-documents/"+str(d["id"])
        assert a.post(dp+"/issue",json={"expected_version":1,"reason":"Self"}).status_code==403
        # Two sessions of the same independent reviewer must not issue twice.
        b2=login("reviewer")
        assert race(dp+"/issue",{"expected_version":1,"reason":"Reviewed"},b,b2)==[200,409]
        b2.close()
        post(a,cp+"/documents",{"expected_version":a.get(cp).json()["version"],"document_id":d["id"]})
    wr="/hr-work/items"
    w=post(a,"/hr-work/workflows",{"name":"Synthetic approval","approver_ids":[ids["reviewer"]]},201)
    item=post(a,wr,{"title":"Synthetic approval","description":"PRIVATE_WORK","kind":"Approval","employee_id":emps["owner"],"workflow_id":w["id"],"due_at":(datetime.now(timezone.utc)+timedelta(days=1)).isoformat()},201)
    wp=wr+"/"+str(item["id"])
    b2=login("reviewer")
    assert race(wp+"/decision",{"expected_version":1,"action":"Approve","reason":"Reviewed"},b,b2)==[200,409]
    for c in (x,m,admin):
        for path in (hp,cp,wp,dp):assert c.get(path).status_code==404
        analytics=c.get("/hr-operations-intelligence").json()
        assert analytics["helpdesk"]["total"]==0 and analytics["work"]["total"]==0 and analytics["offboarding"]["total"]==0
    analytics=a.get("/hr-operations-intelligence").json()
    assert analytics["offboarding"]["ready"]==1 and analytics["work"]["approval_turnaround"]["samples"]==1
    assert "PRIVATE_" not in str(analytics)
    creator_client=a if a.get(cp).json()["created_by"]==ids["author"] else b
    post(creator_client,cp+"/decision",{"expected_version":a.get(cp).json()["version"],"action":"Submit"})
    v=a.get(cp).json()["version"]
    # The concurrent case creator is nondeterministic. Choose the other HR
    # account for completion, otherwise the self-review guard prevents injection.
    reviewer="reviewer" if a.get(cp).json()["created_by"]==ids["author"] else "author"
    # Submission must also be by someone other than the final reviewer.
    # See submission actor selection above.
    final_client=b if reviewer=="reviewer" else a
    final_peer=login(reviewer)
    injected=[]
    def fail(mapper,connection,target):
        if target.action=="HR_EXIT_COMPLETE":
            injected.append(True)
            raise RuntimeError("synthetic rollback")
    event.listen(AuditLog,"before_insert",fail)
    try:
        with pytest.raises(RuntimeError,match="synthetic rollback"):
            final_client.post(cp+"/decision",json={"expected_version":v,"action":"Complete"})
    finally:event.remove(AuditLog,"before_insert",fail)
    assert injected==[True]
    assert a.get(cp).json()["version"]==v and a.get(cp).json()["status"]=="Review"
    assert race(cp+"/decision",{"expected_version":v,"action":"Complete"},final_client,final_peer)==[200,409]
    final_peer.close()
    with SessionLocal() as db:
        assert db.query(HROperationEvent).filter_by(request_id=h["id"],action="TRANSITION").count()==1
        assert db.query(HRWorkEvent).filter_by(item_id=item["id"],action="APPROVE").count()==1
        assert db.query(HROffboardingEvent).filter_by(case_id=case["id"],action="COMPLETE").count()==1
        assert db.query(HRDocumentEvent).filter_by(document_id=d["id"],action="ISSUED").count()==1
    # V11.3: populated compensation data and concurrent decisions on PostgreSQL.
    from models import PayrollAccessGrant, EmployeeCompensation, SalaryStructureVersion, CompensationEvent
    with SessionLocal() as db:
        for name in ("author","reviewer"):
            for cap in ("compensation.read","compensation.manage","period.read","period.manage"):
                db.add(PayrollAccessGrant(user_id=ids[name],capability=cap,granted_by=ids["admin"]))
        db.commit()
    salary="/payroll/compensation"
    basic=post(a,salary+"/components",{"code":"BASIC","name":"Basic","kind":"Earning"},201)["id"]
    deduction=post(a,salary+"/components",{"code":"DED","name":"Deduction","kind":"Deduction"},201)["id"]
    structure={"code":"MONTHLY","name":"Synthetic monthly","expected_version":0,"lines":[{"component_id":basic,"amount":"25000.11"},{"component_id":deduction,"amount":"0.02"}]}
    assert race(salary+"/structures",structure,a,b)==[201,409]
    v1=a.get(salary+"/structures").json()[0]
    assert v1["preview"]["estimated_monthly_net"]=="25000.09"
    v2=post(a,salary+"/structures",{**structure,"expected_version":1},201)
    hist=salary+"/employees/"+str(emps["owner"])+"/history"
    effective=date.today().replace(day=1)
    assert race(hist,{"structure_id":v1["id"],"effective_from":effective.isoformat()},a,b)==[201,409]
    assert o.get(hist).status_code==403
    later=(effective+timedelta(days=32)).replace(day=1)
    period=post(a,"/payroll/periods",{"year":later.year,"month":later.month},201)
    lock="/payroll/periods/"+str(period["id"])+"/lock"
    # A lock transaction takes the shared advisory lock before an assignment starts.
    # Explicitly hold it on an independent connection to verify the assignment waits.
    from sqlalchemy import text
    from threading import Event
    started=Event()
    def revise():
        started.set()
        return a.post(hist,json={"structure_id":v2["id"],"effective_from":later.isoformat()}).status_code
    with engine.begin() as conn:
        conn.execute(text("SELECT pg_advisory_xact_lock(77110302)"))
        with ThreadPoolExecutor(max_workers=1) as pool:
            future=pool.submit(revise)
            try:
                assert started.wait(5)
                # Simulate the final committed lock state under the identical transaction lock.
                conn.execute(text("UPDATE payroll_periods SET status='Locked', version=2 WHERE id=:id"),{"id":period["id"]})
                assert not future.done()
                conn.commit()
                assert future.result(timeout=30)==409
            finally:
                if conn.in_transaction():conn.rollback()
    assert b.post(lock,json={"expected_version":1}).status_code==409
    after=(later+timedelta(days=32)).replace(day=1)
    assert race(hist,{"structure_id":v2["id"],"effective_from":after.isoformat()},a,b)==[201,409]
    revisions=a.get(hist).json()
    assert len(revisions)==2 and revisions[1]["structure"]==v1
    assert revisions[1]["effective_until_exclusive"]==after.isoformat()
    with SessionLocal() as db:
        assert db.query(EmployeeCompensation).count()==2
        assert db.query(SalaryStructureVersion).count()==2
        assert db.query(CompensationEvent).count()==6
    print("V11.3 PostgreSQL compensation concurrency and exact amounts verified")
    # V11.4: process a populated period using the certified compensation data.
    from models import PayrollRun, PayrollEntry, PayrollEntryLine, PayrollRunEvent, PayrollAdjustment
    with SessionLocal() as db:
        for name in ("author","reviewer"):
            db.add(PayrollAccessGrant(user_id=ids[name],capability="run.prepare",granted_by=ids["admin"]))
        db.commit()
    processing="/payroll/processing"
    # The previous owner was offboarded; use a separate active synthetic employee.
    worker=emps["other"]
    post(a,salary+"/employees/"+str(worker)+"/history",{"structure_id":v2["id"],"effective_from":after.isoformat()},201)
    pp=post(a,"/payroll/periods",{"year":after.year,"month":after.month},201)
    pid=pp["id"]
    adj={"period_id":pid,"employee_id":worker,"reference":"BONUS_PG","category":"Bonus","amount":"0.03"}
    assert race(processing+"/adjustments",adj,a,b)==[201,409]
    adj_id=a.get(processing+"/periods/"+str(pid)+"/adjustments").json()[0]["id"]
    calc={"period_id":pid,"expected_revision":0}
    assert race(processing+"/runs",calc,a,b)==[201,409]
    run1=a.get(processing+"/runs").json()[0]
    path1=processing+"/runs/"+str(run1["id"])+"/entries"
    saved=a.get(path1).json()
    entry=next(e for e in saved if e["employee_id"]==worker)
    assert entry["net"]=="25000.12"
    linepath=path1+"/"+str(entry["id"])+"/lines"
    old_lines=a.get(linepath).json()
    assert any(l["source"]=="Adjustment" and l["amount"]=="0.03" for l in old_lines)
    assert o.get(path1).status_code==403
    assert race(processing+"/adjustments/"+str(adj_id)+"/void",{},a,b)==[200,409]
    next_calc={**calc,"expected_revision":1}
    def fail_run(mapper,connection,target):
        if target.action=="PAYROLL_RUN_CALCULATED":raise RuntimeError("synthetic payroll rollback")
    event.listen(AuditLog,"before_insert",fail_run)
    try:
        with pytest.raises(RuntimeError,match="synthetic payroll rollback"):a.post(processing+"/runs",json=next_calc)
    finally:event.remove(AuditLog,"before_insert",fail_run)
    assert len(a.get(processing+"/runs").json())==1
    run2=post(a,processing+"/runs",next_calc,201)
    assert run2["revision"]==2
    path2=processing+"/runs/"+str(run2["id"])+"/entries"
    assert next(e for e in a.get(path2).json() if e["employee_id"]==worker)["net"]=="25000.09"
    assert a.get(path1).json()==saved and a.get(linepath).json()==old_lines
    # Race a new calculation against a real independent period lock.
    gate=Barrier(2)
    def calc_race():
        gate.wait(timeout=10)
        return a.post(processing+"/runs",json={**calc,"expected_revision":2}).status_code
    def lock_race():
        gate.wait(timeout=10)
        return b.post("/payroll/periods/"+str(pid)+"/lock",json={"expected_version":1}).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        fc=pool.submit(calc_race);fl=pool.submit(lock_race)
        result=fc.result(timeout=30);assert fl.result(timeout=30)==200
        assert result in (201,409)
    assert a.post(processing+"/runs",json={**calc,"expected_revision":3 if result==201 else 2}).status_code==409
    with SessionLocal() as db:
        count=3 if result==201 else 2
        assert db.query(PayrollRun).count()==count
        assert db.query(PayrollAdjustment).count()==1
        assert db.query(PayrollRunEvent).count()==count+2
        assert db.query(PayrollEntry).count()>0 and db.query(PayrollEntryLine).count()>0
    print("V11.4 PostgreSQL payroll race, rollback, exact amounts and snapshot preservation verified")
    # V11.5: fully configured payroll for a subsequent period.
    from models import PayrollApproval, PayrollApprovalEvent, PayrollFinalization, PayrollPeriod, EmployeeLifecycle
    gov="/payroll/governance"
    future=(after+timedelta(days=32)).replace(day=1)
    with SessionLocal() as db:
        for name,caps in (("author",("run.approve","run.finalize")),("reviewer",("run.approve","run.finalize")),("admin",("period.read","compensation.read","run.finalize","audit.read"))):
            for cap in caps:db.add(PayrollAccessGrant(user_id=ids[name],capability=cap,granted_by=ids["admin"]))
        db.commit()
    # Configure every employee that remains eligible, including any historical fixture
    # whose lifecycle date does not match the future period.
    from payroll_processing_router import candidates
    gp=post(a,"/payroll/periods",{"year":future.year,"month":future.month},201)
    with SessionLocal() as db:
        eligible=[(e.id,issue) for e,issue in candidates(db,db.get(PayrollPeriod,gp["id"]))]
        assert all(issue is None for _,issue in eligible),eligible
        configured={e.employee_id for e in db.query(EmployeeCompensation)}
    for eid,_ in eligible:
        if eid not in configured:
            post(a,salary+"/employees/"+str(eid)+"/history",{"structure_id":v2["id"],"effective_from":future.isoformat()},201)
    gr=post(a,processing+"/runs",{"period_id":gp["id"],"expected_revision":0},201)
    assert gr["status"]=="Calculated" and gr["blocked_count"]==0 and gr["calculated_count"]>0
    assert gr["net"]==str((__import__("decimal").Decimal("25000.09")*gr["calculated_count"]).quantize(__import__("decimal").Decimal("0.01")))
    a2=login("author")
    sub={"run_id":gr["id"],"expected_revision":gr["revision"]}
    assert race(gov+"/submit",sub,a,a2)==[201,409]
    approval=a.get(gov+"/queue").json()["approvals"][0]
    gpath=gov+"/approvals/"+str(approval["id"])
    assert a.post(gpath+"/decision",json={"expected_version":1,"action":"Review"}).status_code==403
    assert o.get(gpath+"/entries").status_code==403
    assert b.get(gpath+"/history").status_code==403
    original=b.get(gpath+"/entries").json()
    assert race(gpath+"/decision",{"expected_version":1,"action":"Review"},b,b2)==[200,409]
    assert race(gpath+"/decision",{"expected_version":2,"action":"Approve"},b,b2)==[200,409]
    assert b.post(gpath+"/decision",json={"expected_version":3,"action":"Finalize"}).status_code==403
    assert a.post(gpath+"/decision",json={"expected_version":3,"action":"Finalize"}).status_code==403
    assert b.post("/payroll/periods/"+str(gp["id"])+"/lock",json={"expected_version":1}).status_code==409
    def fail_finalize(mapper,connection,target):
        if target.action=="PAYROLL_GOV_FINALIZE":raise RuntimeError("synthetic PG governance rollback")
    event.listen(AuditLog,"before_insert",fail_finalize)
    try:
        with pytest.raises(RuntimeError,match="synthetic PG governance rollback"):
            admin.post(gpath+"/decision",json={"expected_version":3,"action":"Finalize"})
    finally:event.remove(AuditLog,"before_insert",fail_finalize)
    with SessionLocal() as db:
        assert db.query(PayrollFinalization).count()==0
        assert db.get(PayrollPeriod,gp["id"]).status=="Open"
        assert db.get(PayrollApproval,approval["id"]).version==3
    admin2=login("admin")
    assert race(gpath+"/decision",{"expected_version":3,"action":"Finalize"},admin,admin2)==[200,409]
    assert b.get(gpath+"/entries").json()==original
    assert [e["action"] for e in admin.get(gpath+"/history").json()]==["Submit","Review","Approve","Finalize"]
    with SessionLocal() as db:
        seal=db.query(PayrollFinalization).one()
        assert seal.run_id==gr["id"] and seal.finalized_by==ids["admin"]
        assert db.get(PayrollPeriod,gp["id"]).status=="Locked"
        assert db.query(PayrollApprovalEvent).count()==4
    a2.close();admin2.close()
    print("V11.5 PostgreSQL concurrent governance, independent finalization and atomic rollback verified")
    # V11.6: exercise real sealed payroll and populated PDF restoration.
    from models import PayrollPayslip, PayrollPayslipPublication, PayrollPayslipEvent
    from hashlib import sha256
    from io import BytesIO
    from pypdf import PdfReader
    ps="/payroll/payslips"
    with SessionLocal() as db:
        seal_id=db.query(PayrollFinalization).one().id
        for name in ("author","reviewer","admin"):
            db.add(PayrollAccessGrant(user_id=ids[name],capability="payslip.read",granted_by=ids["admin"]))
        db.commit()
    payload={"finalization_id":seal_id,"employee_id":worker}
    assert x.get(ps).json()==[]
    def fail_payslip(action,callback):
        observed=[]
        def fail(mapper,connection,target):
            if target.action==action:
                observed.append(True);raise RuntimeError("synthetic PG payslip rollback")
        event.listen(AuditLog,"before_insert",fail)
        try:
            with pytest.raises(RuntimeError,match="synthetic PG payslip rollback"):callback()
        finally:event.remove(AuditLog,"before_insert",fail)
        assert observed==[True]
    fail_payslip("PAYSLIP_GENERATED",lambda:a.post(ps+"/generate",json=payload))
    with SessionLocal() as db:
        assert db.query(PayrollPayslip).count()==0
        assert db.query(PayrollPayslipEvent).count()==0
    a3=login("author")
    assert race(ps+"/generate",payload,a,a3)==[201,409]
    slip=a.get(ps).json()[0];sp=ps+"/"+str(slip["id"])
    assert slip["status"]=="Generated" and not slip["can_publish"]
    assert x.get(sp+"/pdf").status_code==404
    assert o.get(sp+"/pdf").status_code==404
    assert a.post(sp+"/publish").status_code==403
    preview=a.get(sp+"/pdf");assert preview.status_code==200
    pdf_bytes=preview.content
    assert sha256(pdf_bytes).hexdigest()==slip["sha256"]
    body=" ".join(p.extract_text() for p in PdfReader(BytesIO(pdf_bytes)).pages)
    assert "25000.09" in body and "QA-other" in body and "Not proof of payment" in body
    fail_payslip("PAYSLIP_PUBLISHED",lambda:admin.post(sp+"/publish"))
    with SessionLocal() as db:assert db.query(PayrollPayslipPublication).count()==0
    assert x.get(sp+"/pdf").status_code==404
    admin3=login("admin")
    assert race(sp+"/publish",{},admin,admin3)==[200,409]
    assert x.get(sp+"/pdf").content==pdf_bytes
    assert [v["id"] for v in x.get(ps).json()]==[slip["id"]]
    assert o.get(sp+"/pdf").status_code==404
    assert x.get(sp+"/history").status_code==403
    assert [v["action"] for v in admin.get(sp+"/history").json()]==["Downloaded","Published","Downloaded","Generated"]
    with SessionLocal() as db:
        row=db.query(PayrollPayslip).one()
        assert row.pdf_bytes==pdf_bytes and row.sha256==slip["sha256"]
        assert db.query(PayrollPayslipPublication).count()==1
        assert db.query(PayrollPayslipEvent).count()==4
    a3.close();admin3.close()
    print("V11.6 PostgreSQL concurrent payslip generation, publication, rollback, ownership and PDF integrity verified")
    import os as release_os
    release_os.environ["HUMAVELIOS_RELEASE_DISBURSEMENTS"]="1"
    # V11.7: competing external payment evidence and independent review.
    from models import PayrollDisbursement, PayrollDisbursementGrant, PayrollDisbursementEvent
    pay="/payroll/disbursements"
    with SessionLocal() as db:
        for name,caps in (("author",("disbursement.read","disbursement.prepare","disbursement.approve")),("reviewer",("disbursement.read","disbursement.approve"))):
            for cap in caps:
                db.add(PayrollDisbursementGrant(user_id=ids[name],capability=cap,granted_by=ids["admin"]))
        payment_entry=db.query(PayrollEntry).filter_by(run_id=gr["id"],employee_id=worker).one().id
        db.commit()
    evidence={"finalization_id":seal_id,"entry_id":payment_entry,"amount":"25000.09","method":"BankTransfer","reference":"SYN-PG-PAY-1"}
    assert admin.get(pay).status_code==403
    assert x.get(pay).status_code==403
    a4=login("author")
    b4=login("reviewer")
    fail_payslip("DISBURSEMENT_RECORDED",lambda:a.post(pay,json=evidence))
    assert a.get(pay).json()==[]
    assert race(pay,evidence,a,a4)==[201,409]
    row=a.get(pay).json()[0]
    dp=pay+"/"+str(row["id"])+"/decision"
    assert a.post(dp,json={"expected_version":1,"action":"Processing"}).status_code==403
    assert race(dp,{"expected_version":1,"action":"Processing"},b,b4)==[200,409]
    fail_payslip("DISBURSEMENT_FAILED",lambda:b.post(dp,json={"expected_version":2,"action":"Failed"}))
    assert a.get(pay).json()[0]["status"]=="Processing"
    assert race(dp,{"expected_version":2,"action":"Failed"},b,b4)==[200,409]
    retry={**evidence,"reference":"SYN-PG-PAY-2"}
    assert race(pay,retry,a,a4)==[201,409]
    record=a.get(pay).json()[0]
    assert record["attempt"]==2
    rp=pay+"/"+str(record["id"])+"/decision"
    assert race(rp,{"expected_version":1,"action":"Paid","payment_date":date.today().isoformat()},b,b4)==[200,409]
    assert a.post(pay,json={**evidence,"reference":"SYN-PG-PAY-3"}).status_code==409
    with SessionLocal() as db:
        assert db.query(PayrollDisbursement).count()==2
        assert db.query(PayrollDisbursement).filter_by(status="Paid",active_slot=1).count()==1
        assert db.query(PayrollDisbursementEvent).count()==5
        assert db.query(PayrollPayslip).one().pdf_bytes==pdf_bytes
    a4.close();b4.close()
    print("V11.7 PostgreSQL competing payment records, review, retry and atomic audit rollback verified")
    # Prove repeatable-read behavior with a concurrent commit on a separate connection.
    with engine.connect().execution_options(isolation_level="REPEATABLE READ") as conn:
        with conn.begin():
            before=conn.execute(select(HROperationRequest.status).where(HROperationRequest.id==h["id"])).scalar_one()
            with SessionLocal() as writer:
                row=writer.get(HROperationRequest,h["id"]);row.status="In Progress";writer.commit()
            assert conn.execute(select(HROperationRequest.status).where(HROperationRequest.id==h["id"])).scalar_one()==before
    # Bounded synthetic benchmark, measuring API end-to-end time and SQL statement count.
    from time import perf_counter
    from sqlalchemy import insert
    from statistics import median
    n=10000
    now=datetime.utcnow()
    with SessionLocal() as db:
        db.execute(insert(HROperationRequest),[{"employee_id":emps["owner"],"created_by":ids["owner"],"category":"General","title":"Synthetic load","description":"Synthetic benchmark","priority":"High","status":"Submitted","created_at":now-timedelta(days=2),"version":1} for _ in range(n)])
        db.commit()
    durations=[];counts=[]
    def count_sql(*args):counts[-1]+=1
    event.listen(engine,"before_cursor_execute",count_sql)
    try:
        for _ in range(3):
            counts.append(0);t=perf_counter()
            res=a.get("/hr-operations-intelligence")
            durations.append((perf_counter()-t)*1000)
            assert res.status_code==200,res.text
            assert res.json()["helpdesk"]["total"]==n+1
    finally:event.remove(engine,"before_cursor_execute",count_sql)
    print(f"V10.8 benchmark records={n+1} median_ms={median(durations):.1f} max_ms={max(durations):.1f} sql_max={max(counts)}")
    assert max(counts)<=35
    assert max(durations)<10000
    for c in (a,b,b2,o,x,m,admin):c.close()

