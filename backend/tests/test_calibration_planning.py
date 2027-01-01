"""Synthetic human calibration and planning-only compensation approvals."""
import base64
import os
import sys
from datetime import datetime,date,timedelta
from pathlib import Path
from decimal import Decimal


def test_calibration_planning(tmp_path):
    os.environ["DATABASE_URL"]="sqlite:///"+(tmp_path/"calibration.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL","PEOPLEOS_ADMIN_PASSWORD","PEOPLEOS_MFA_TOTP_SECRET"):
        os.environ.pop(key,None)
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
    from main import app,hash_password
    from database import SessionLocal
    from models import User, Employee, PayrollAccessGrant, EmployeeCompensation, SalaryStructureVersion, SalaryStructureLine,SalaryComponent,PayrollRun,AuditLog
    from review_models import ReviewCycle,ReviewSubject,ReviewEvidenceDraft
    from calibration_models import CompensationPlanEvent, CompensationPlanProposal
    from fastapi.testclient import TestClient
    password="Synthetic!Planning9";salt=b"synthetic-planning"
    ids={};today=date.today()
    with SessionLocal() as db:
        for name,role in (("planner","hr"),("approver","hr"),("ungranted","hr"),("admin","admin"),("employee","employee")):
            u=User(email=name+"-calibration@example.com",role=role,is_active=True,password_hash=hash_password(password,salt),
                   password_salt=base64.urlsafe_b64encode(salt).decode())
            db.add(u);db.flush();ids[name]=u.id
        for name,grants in (("planner",("period.read","compensation.read","compensation.manage","run.approve")),
                            ("approver",("period.read","compensation.read","run.approve"))):
            for cap in grants:db.add(PayrollAccessGrant(user_id=ids[name],capability=cap,granted_by=ids["admin"]))
        employee=Employee(employee_id="SYN-CAL",full_name="Synthetic plan employee",email="employee-calibration@example.com",
                          department="Test",designation="Analyst",employment_type="Full-Time",date_of_joining=datetime.utcnow()-timedelta(days=365))
        db.add(employee);db.flush();eid=employee.id
        cycle=ReviewCycle(title="Synthetic closed review",period_start=today-timedelta(days=90),period_end=today-timedelta(days=1),
                          deadline=today,status="Closed",created_by=ids["planner"])
        db.add(cycle);db.flush();cid=cycle.id
        s=ReviewSubject(cycle_id=cid,employee_id=eid)
        db.add(s);db.flush();sid=s.id
        db.add(ReviewEvidenceDraft(subject_id=sid,revision=1,evidence_json="{}",draft_text="Synthetic draft",created_by=ids["planner"]))
        component=SalaryComponent(code="BASIC",name="Basic",kind="Earning",created_by=ids["planner"])
        structure=SalaryStructureVersion(code="SYN",name="Synthetic structure",version=1,created_by=ids["planner"])
        db.add_all([component,structure]);db.flush()
        db.add(SalaryStructureLine(structure_id=structure.id,component_id=component.id,amount=Decimal("10000.00")))
        db.add(EmployeeCompensation(employee_id=eid,structure_id=structure.id,effective_from=today-timedelta(days=100),created_by=ids["planner"]))
        db.commit()
    clients={}
    for name in ids:
        c=TestClient(app,raise_server_exceptions=False)
        assert c.post("/auth/login",json={"email":name+"-calibration@example.com","password":password}).status_code==200
        clients[name]=c
    planner,approver,ungranted,admin,employee=(clients[k] for k in ("planner","approver","ungranted","admin","employee"))
    cal="/calibration/subjects/"+str(sid);base="/payroll/compensation-planning"
    assert employee.get(cal).status_code==403
    assert admin.get(cal).status_code==403
    for c in (ungranted,admin,employee):assert c.get(base+"/plans").status_code==403
    payload={"expected_version":1,"draft_revision":1,"rating":"Meets expectations","rationale":"Human reviewed synthetic evidence"}
    assert planner.post(cal,json={**payload,"rating":"Auto generated"}).status_code==422
    p=planner.post(cal,json=payload);assert p.status_code==201,p.text
    assert p.json()["draft_revision"]==1
    assert planner.get(cal).json()["items"][0]["draft_revision"]==1
    d="/calibration/decisions/"+str(p.json()["id"])
    decision={"expected_version":1,"action":"Approved","note":"Independent human review"}
    assert planner.post(d,json=decision).status_code==403
    assert employee.post(d,json=decision).status_code==403
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    barrier=Barrier(2)
    def attempt(client):
        barrier.wait(timeout=5)
        return client.post(d,json=decision)
    with ThreadPoolExecutor(max_workers=2) as pool:
        decisions=list(pool.map(attempt,(approver,ungranted)))
    assert sorted(r.status_code for r in decisions)==[200,409],[r.text for r in decisions]
    result=next(r for r in decisions if r.status_code==200)
    assert result.json()["draft_revision"]==1
    assert planner.post("/review-engine/subjects/"+str(sid)+"/draft",json={"expected_version":3}).status_code==409
    plan={"title":"Synthetic plan","cycle_id":cid,"effective_date":str(today+timedelta(days=1)),"currency":"INR","monthly_budget":"1000.00"}
    assert approver.post(base+"/plans",json=plan).status_code==403
    p=planner.post(base+"/plans",json=plan);assert p.status_code==201,p.text
    root=base+"/plans/"+str(p.json()["id"]);plan_id=p.json()["id"]
    assert planner.get(root+"/eligible").json()["items"]==[{"subject_id":sid,"employee_name":"Synthetic plan employee","baseline_gross":"10000.00","eligible":True}]
    proposal={"subject_id":sid,"expected_version":1,"proposed_gross":"11000.01","rationale":"Synthetic business rationale"}
    assert planner.post(root+"/proposals",json=proposal).status_code==422
    assert planner.post(root+"/proposals",json={**proposal,"proposed_gross":"9999.99"}).status_code==422
    p=planner.post(root+"/proposals",json={**proposal,"proposed_gross":"10500.00"})
    assert p.status_code==201,p.text
    assert planner.post(root+"/proposals",json={**proposal,"proposed_gross":"11000.00"}).status_code==409
    p=planner.post(root+"/proposals",json={**proposal,"expected_version":2,"proposed_gross":"11000.00"})
    assert p.status_code==201,p.text
    assert p.json()["proposal"]["revision"]==2
    p=planner.post(root+"/submit",json={"expected_version":3});assert p.status_code==200,p.text
    assert p.json()["remaining_monthly_budget"]=="0.00"
    decision={"expected_version":4,"action":"Approved","note":"Independent compensation review"}
    assert planner.post(root+"/decision",json=decision).status_code==403
    with SessionLocal() as db:
        existing=db.query(EmployeeCompensation).one()
        new=EmployeeCompensation(employee_id=eid,structure_id=existing.structure_id,effective_from=today,created_by=ids["planner"])
        db.add(new);db.commit()
    assert approver.post(root+"/decision",json=decision).status_code==409
    assert approver.post(root+"/decision",json={**decision,"action":"Returned"}).status_code==200
    p=planner.post(root+"/proposals",json={**proposal,"expected_version":5,"proposed_gross":"11000.00"});assert p.status_code==201,p.text
    assert planner.post(root+"/submit",json={"expected_version":6}).status_code==200
    p=approver.post(root+"/decision",json={**decision,"expected_version":7});assert p.status_code==200,p.text
    assert p.json()["status"]=="Approved" and p.json()["applied_to_payroll"] is False
    assert planner.post(root+"/proposals",json={**proposal,"expected_version":8,"proposed_gross":"11000.00"}).status_code==409
    with SessionLocal() as db:
        assert db.query(EmployeeCompensation).count()==2
        assert db.query(PayrollRun).count()==0
        assert db.query(CompensationPlanProposal).filter_by(plan_id=plan_id).count()==3
        assert db.query(CompensationPlanEvent).filter_by(plan_id=plan_id).count()==8
        logs=db.query(AuditLog).filter(AuditLog.action.like("COMPENSATION_PLAN_%")).all()
        assert len(logs)==8
        assert not any("11000" in str(log.details) or log.target_id for log in logs)
        assert db.query(SalaryStructureLine).one().amount==Decimal("10000.00")
        grant=db.query(PayrollAccessGrant).filter_by(user_id=ids["approver"],capability="run.approve").one()
        grant.revoked_at=datetime.utcnow();db.commit()
    assert approver.get(root).status_code==403
