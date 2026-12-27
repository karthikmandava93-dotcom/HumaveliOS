"""Recorded candidate update follow-up filter, scope and pagination."""
import os,sys,base64
from pathlib import Path
from datetime import datetime,timedelta,timezone

def test_candidate_followup(tmp_path):
    os.environ["DATABASE_URL"]="sqlite:///"+(tmp_path/"candidate-followup.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL","PEOPLEOS_ADMIN_PASSWORD","PEOPLEOS_MFA_TOTP_SECRET"):os.environ.pop(key,None)
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
    from main import app,hash_password
    from database import SessionLocal
    from models import User,Candidate
    from fastapi.testclient import TestClient
    now=datetime.now(timezone.utc).replace(tzinfo=None)
    salt=b"synthetic-follow";password="Synthetic!Follow9"
    with SessionLocal() as db:
        for role in ("hr","manager","employee"):
            db.add(User(email=f"followup-{role}@example.com",role=role,is_active=True,
                password_hash=hash_password(password,salt),password_salt=base64.urlsafe_b64encode(salt).decode()))
        def add(name,stage,days,archived=False):
            row=Candidate(candidate_id=name,full_name=name,email=f"{name}@example.com",role="Analyst",department="Operations",
                source="Direct",recruiter="Synthetic Recruiter",stage=stage,applied_date=now-timedelta(days=100),
                created_at=now-timedelta(days=100),updated_at=now-timedelta(days=days),deleted_at=now if archived else None)
            db.add(row);db.flush();return row.id
        old=add("OldActive","Screening",31)
        medium=add("MediumActive","Interview",15)
        recent=add("RecentActive","Applied",8)
        add("OldHired","Hired",90)
        add("OldRejected","Rejected",90)
        add("OldWithdrawn","Withdrawn",90)
        add("OldArchived","Offer",90,True)
        for n in range(105):add(f"Fresh{n}","Applied",0)
        db.commit()
    clients={}
    for role in ("hr","manager","employee"):
        c=TestClient(app);r=c.post("/auth/login",json={"email":f"followup-{role}@example.com","password":password})
        assert r.status_code==200,r.text
        clients[role]=c
    hr=clients["hr"]
    root="/candidates"
    assert TestClient(app).get(root+"?last_update_days=14").status_code==401
    for role in ("manager","employee"):
        assert clients[role].get(root+"?last_update_days=14").status_code==403
    assert old not in [r["id"] for r in hr.get(root).json()]
    assert [r["id"] for r in hr.get(root+"?last_update_days=7").json()]==[old,medium,recent]
    assert [r["id"] for r in hr.get(root+"?last_update_days=14").json()]==[old,medium]
    assert [r["id"] for r in hr.get(root+"?last_update_days=30").json()]==[old]
    assert [r["id"] for r in hr.get(root+"?last_update_days=7&skip=1&limit=1").json()]==[medium]
    assert [r["id"] for r in hr.get(root+"?last_update_days=7&stage=Interview&recruiter=Synthetic%20Recruiter").json()]==[medium]
    assert hr.get(root+"?last_update_days=7&stage=Hired").json()==[]
    assert hr.get(root+"?last_update_days=7&archived=true").status_code==400
    assert hr.get(root+"?last_update_days=7&interview_window=all").status_code==400
    assert hr.get(root+"?last_update_days=0").status_code==422
    assert hr.get(root+"?last_update_days=181").status_code==422
