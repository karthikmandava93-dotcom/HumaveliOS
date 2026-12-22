"""Interview scorecards remain HR-only, append-only and separate from stage decisions."""
import base64
import os
import sys
from datetime import datetime
from pathlib import Path


def test_interview_scorecard_lifecycle(tmp_path):
    os.environ["DATABASE_URL"] = "sqlite:///" + (tmp_path / "scorecards.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL", "PEOPLEOS_ADMIN_PASSWORD", "PEOPLEOS_MFA_TOTP_SECRET"):
        os.environ.pop(key, None)
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from main import app, hash_password
    from database import SessionLocal
    from models import AuditLog, Candidate, InterviewScorecard, User
    from fastapi.testclient import TestClient

    password = "Synthetic!Score9"
    salt = b"synthetic-scorecard"
    with SessionLocal() as db:
        for name, role in (("hr1", "hr"), ("hr2", "hr"), ("admin", "admin"), ("manager", "manager"), ("employee", "employee")):
            db.add(User(email=f"score-{name}@example.com", role=role, password_hash=hash_password(password, salt),
                        password_salt=base64.urlsafe_b64encode(salt).decode(), is_active=True))
        for n, stage in [(1, "Interview"), (2, "Applied")]:
            db.add(Candidate(candidate_id=f"SCORE-{n}", full_name=f"Synthetic candidate {n}",
                             email=f"candidate-{n}@example.com", role="Analyst", department="Test",
                             source="Direct", stage=stage, applied_date=datetime.utcnow()))
        db.commit()
        ids = [r.id for r in db.query(Candidate).filter(Candidate.candidate_id.like("SCORE-%")).order_by(Candidate.id).all()]
    clients = {}
    for name in ("hr1", "hr2", "admin", "manager", "employee"):
        client = TestClient(app)
        assert client.post("/auth/login", json={"email":f"score-{name}@example.com", "password":password}).status_code == 200
        clients[name] = client
    hr, hr2 = clients["hr1"], clients["hr2"]
    url = f"/candidates/{ids[0]}/interview-scorecards"
    other = f"/candidates/{ids[1]}/interview-scorecards"
    payload = {"round_number":1, "role_knowledge":4, "problem_solving":3, "communication":0,
               "practical_demonstration":5, "evidence":"Synthetic job-related work sample evidence."}
    assert TestClient(app).get(url).status_code == 401
    for role in ("admin", "manager", "employee"):
        assert clients[role].get(url).status_code == 403
        assert clients[role].post(url,json=payload).status_code == 403
    response = hr.get(url)
    assert response.headers["cache-control"] == "no-store"
    assert response.json() == {"records":[], "has_more":False, "can_submit":True, "own_rounds":[]}
    assert hr.post(other,json=payload).status_code == 409
    assert hr.post(url,json={**payload,"role_knowledge":True}).status_code == 422
    assert hr.post(url,json={**payload,"role_knowledge":6}).status_code == 422
    assert hr.post(url,json={**payload,"round_number":11}).status_code == 422
    assert hr.post(url,json={**payload,"evidence":" "}).status_code == 422
    assert hr.post(url,json={**payload,"reviewer_id":99}).status_code == 422
    assert hr.post(url,json={**payload,"role_knowledge":0,"problem_solving":0,"practical_demonstration":0}).status_code == 422
    created = hr.post(url,json=payload)
    assert created.status_code == 201, created.text
    assert created.json()["own_review"] is True
    assert created.json()["ratings"]["communication"] == 0
    assert hr.post(url,json=payload).status_code == 409
    assert hr2.post(url,json=payload).status_code == 201
    assert hr.post(url,json={**payload,"round_number":2}).status_code == 201
    listing = hr.get(url+"?limit=1").json()
    assert listing["has_more"] is True and listing["own_rounds"] == [1,2]
    assert hr.get(url+"?limit=1&offset=1").json()["records"][0]["own_review"] is False
    assert hr.get(other).json()["records"] == []
    with SessionLocal() as db:
        assert db.get(Candidate,ids[0]).stage == "Interview"
        assert db.query(InterviewScorecard).count() == 3
        logs = db.query(AuditLog).filter_by(action="INTERVIEW_SCORECARD_CREATED").all()
        assert len(logs) == 3 and all(log.details == "Interview scorecard recorded" for log in logs)
        assert all(log.before_data is None and log.after_data is None for log in logs)
    assert hr.patch(f"/candidates/{ids[0]}/stage?stage=Offer").status_code == 200
    assert hr.get(url).json()["can_submit"] is False
    assert hr.post(url,json={**payload,"round_number":3}).status_code == 409
    assert hr.delete(f"/candidates/{ids[0]}").status_code == 200
    assert hr.get(url).status_code == 404
    assert hr.post(url,json=payload).status_code == 404
    assert hr.post(f"/candidates/{ids[0]}/restore").status_code == 200
    assert len(hr.get(url).json()["records"]) == 3
