"""Verify date-filtered interview agenda before pagination; no stage mutation."""
import base64
import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

def test_interview_agenda(tmp_path):
    os.environ["DATABASE_URL"] = "sqlite:///" + (tmp_path / "agenda.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL", "PEOPLEOS_ADMIN_PASSWORD", "PEOPLEOS_MFA_TOTP_SECRET"):
        os.environ.pop(key, None)
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from main import app, hash_password
    from database import SessionLocal
    from models import Candidate, User
    from fastapi.testclient import TestClient

    today = datetime.combine(datetime.now(timezone.utc).date(), datetime.min.time())
    salt = b"agenda-test"
    password = "Synthetic!Agenda9"
    with SessionLocal() as db:
        for role in ("hr", "admin", "manager", "employee"):
            db.add(User(email=f"agenda-{role}@example.com", role=role, password_hash=hash_password(password, salt),
                        password_salt=base64.urlsafe_b64encode(salt).decode(), is_active=True))
        for key, stage, interview, archived in [
            ("PAST", "Interview", today-timedelta(days=2), False),
            ("TODAY", "Interview", today+timedelta(hours=10), False),
            ("FUTURE", "Interview", today+timedelta(days=3), False),
            ("NONE", "Interview", None, False),
            ("OFFER", "Offer", today, False),
            ("ARCHIVE", "Interview", today, True),
        ]:
            db.add(Candidate(candidate_id=f"AGENDA-{key}", full_name=f"Synthetic {key}", email=f"agenda-{key.lower()}@candidate.example.com",
                             role="Analyst", department="Test", source="Direct", stage=stage, applied_date=today-timedelta(days=10),
                             interview_date=interview, deleted_at=today if archived else None))
        db.commit()
    clients={}
    for role in ("hr","admin","manager","employee"):
        client=TestClient(app)
        response=client.post("/auth/login",json={"email":f"agenda-{role}@example.com","password":password})
        assert response.status_code==200, response.text
        clients[role]=client
    hr=clients["hr"]
    def ids(window, extra=""):
        response=hr.get("/candidates?interview_window="+window+extra)
        assert response.status_code==200,response.text
        return [row["candidate_id"] for row in response.json()]
    assert ids("all")==["AGENDA-PAST","AGENDA-TODAY","AGENDA-FUTURE","AGENDA-NONE"]
    assert ids("today")==["AGENDA-TODAY"]
    assert ids("upcoming")==["AGENDA-TODAY","AGENDA-FUTURE"]
    assert ids("past")==["AGENDA-PAST"]
    assert ids("unscheduled")==["AGENDA-NONE"]
    assert ids("upcoming","&skip=1&limit=1")==["AGENDA-FUTURE"]
    assert ids("all","&search=FUTURE")==["AGENDA-FUTURE"]
    assert hr.get("/candidates?interview_window=all&archived=true").status_code==400
    assert hr.get("/candidates?interview_window=all&stage=Offer").status_code==400
    assert hr.get("/candidates?interview_window=unsupported").status_code==422
    assert TestClient(app).get("/candidates?interview_window=all").status_code==401
    for role in ("admin","manager","employee"):
        assert clients[role].get("/candidates?interview_window=all").status_code==403
    with SessionLocal() as db:
        assert db.query(Candidate).filter(Candidate.candidate_id=="AGENDA-OFFER").one().stage=="Offer"
