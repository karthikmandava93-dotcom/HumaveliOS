"""Payroll evidence endpoints enforce existing explicit payroll capability grants."""
import os
import sys
import base64
from pathlib import Path
from datetime import datetime
from decimal import Decimal

def test_payroll_intelligence_api(tmp_path):
    os.environ["DATABASE_URL"]="sqlite:///"+(tmp_path/"intelligence.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL","PEOPLEOS_ADMIN_PASSWORD","PEOPLEOS_MFA_TOTP_SECRET"):
        os.environ.pop(key,None)
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
    from main import app,hash_password
    from database import SessionLocal
    from models import User, Employee, PayrollAccessGrant, PayrollPeriod, PayrollRun, PayrollEntry, PayrollEntryLine
    from fastapi.testclient import TestClient
    password="Synthetic!PayrollIntel9"
    salt=b"synthetic-payroll-intelligence"
    ids={}
    with SessionLocal() as db:
        for name,role in (("auditor","hr"),("hr","hr"),("admin","admin"),("employee","employee")):
            u=User(email=name+"-intelligence@example.com",role=role,is_active=True,
                   password_hash=hash_password(password,salt),password_salt=base64.urlsafe_b64encode(salt).decode())
            db.add(u);db.flush();ids[name]=u.id
        for capability in ("period.read","compensation.read","audit.read"):
            db.add(PayrollAccessGrant(user_id=ids["auditor"],capability=capability,granted_by=ids["admin"]))
        for capability in ("period.read","compensation.read"):
            db.add(PayrollAccessGrant(user_id=ids["hr"],capability=capability,granted_by=ids["admin"]))
        e=Employee(employee_id="SYN-PI",full_name="Synthetic payroll record",email="synthetic-pi@example.com",
                   department="Test",designation="Analyst",employment_type="Full-Time",date_of_joining=datetime(2020,1,1))
        db.add(e);db.flush()
        run_ids=[]
        for m,gross in ((11,Decimal("10000")),(12,Decimal("12500"))):
            p=PayrollPeriod(year=2026,month=m,currency="INR",created_by=ids["auditor"])
            db.add(p);db.flush()
            r=PayrollRun(period_id=p.id,revision=1,period_version=1,status="Calculated",created_by=ids["auditor"])
            db.add(r);db.flush();run_ids.append(r.id)
            row=PayrollEntry(run_id=r.id,employee_id=e.id,employee_code=e.employee_id,employee_name=e.full_name,
                             status="Calculated",gross=gross,deductions=Decimal("1000"),employer=Decimal("0"),net=gross-1000)
            db.add(row);db.flush()
            db.add_all([PayrollEntryLine(entry_id=row.id,code="BASIC",name="Basic",kind="Earning",source="Structure",amount=gross),
                        PayrollEntryLine(entry_id=row.id,code="TAX",name="Deduction",kind="Deduction",source="Structure",amount=Decimal("1000"))])
        db.commit()
    previous,current=run_ids
    clients={}
    for name in ids:
        c=TestClient(app,raise_server_exceptions=False)
        assert c.post("/auth/login",json={"email":name+"-intelligence@example.com","password":password}).status_code==200
        clients[name]=c
    root="/payroll/intelligence"
    path=f"{root}/runs/{current}/audit"
    payload={"run_id":current,"compare_run_id":previous,"question":"What is total net pay?"}
    assert TestClient(app).get(root+"/runs").status_code==401
    for name in ("hr","admin","employee"):
        assert clients[name].get(root+"/runs").status_code==403
        assert clients[name].get(path).status_code==403
        assert clients[name].post(root+"/query",json=payload).status_code==403
    c=clients["auditor"]
    r=c.get(root+"/runs");assert r.status_code==200,r.text
    assert r.headers["cache-control"]=="no-store"
    assert [x["id"] for x in r.json()["items"]]==[current,previous]
    report=c.get(path,params={"compare_run_id":previous})
    assert report.status_code==200,report.text
    data=report.json()
    assert data["audit"]["totals"]["net"]=="11500.00"
    assert data["audit"]["finding_count"]==0
    assert data["audit"]["attention"]["items"]==[] and data["audit"]["attention"]["ai_enabled"] is False
    assert data["variance"]["total_changes"]["net"]=="2500.00"
    assert data["variance"]["review_count"]==1
    assert c.get(path,params={"compare_run_id":current}).status_code==422
    answer=c.post(root+"/query",json=payload)
    assert answer.status_code==200,answer.text
    assert "11500.00" in answer.json()["answer"]
    assert answer.json()["ai_enabled"] is False
    assert answer.json()["source"]["source_revision"]=="1"
    assert answer.json()["source"]["captured_at"] and answer.json()["source"]["currency"]=="INR"
    assert answer.headers["cache-control"]=="no-store"
    assert "Synthetic payroll record" not in answer.text
    denied_query=c.post(root+"/query",json={**payload,"run_id":999999999,"question":"Show net pay for Alice"})
    assert denied_query.status_code==200
    assert denied_query.json()["intent"]=="unsupported" and denied_query.json()["source"] is None
    variance=c.post(root+"/query",json={**payload,"question":"Explain the variance"}).json()
    assert "2500.00" in variance["answer"] and "Matched calculated net change" in variance["answer"]
    assert variance["source"]["compare_source_revision"]=="1"
    with SessionLocal() as db:
        grant=db.query(PayrollAccessGrant).filter_by(user_id=ids["auditor"],capability="audit.read").one()
        grant.revoked_at=datetime.utcnow();db.commit()
    assert c.get(path).status_code==403
