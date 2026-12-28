"""Pulse survey confidentiality, cohort snapshots and aggregate-only lifecycle."""
import base64
import os
import sys
from datetime import datetime, timezone, timedelta
from pathlib import Path


def test_pulse_survey_lifecycle(tmp_path):
    os.environ["DATABASE_URL"] = "sqlite:///" + (tmp_path / "pulse.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL", "PEOPLEOS_ADMIN_PASSWORD", "PEOPLEOS_MFA_TOTP_SECRET"):
        os.environ.pop(key, None)
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from main import app, hash_password
    from database import SessionLocal
    from models import AuditLog, Employee, User, UserEmployeeLink, PulseSurvey, PulseEligibility, PulseAggregate
    from fastapi.testclient import TestClient
    from sqlalchemy import event
    import pytest
    password = "Synthetic!Pulse9"
    salt = b"synthetic-pulse"
    ids = {}
    with SessionLocal() as db:
        for name, role in (("hr", "hr"), ("admin", "admin"), ("manager", "manager"),
                           ("employee", "employee"), ("other", "employee"), ("sixth", "employee"),
                           ("unlinked", "employee")):
            user = User(email=f"pulse-{name}@example.com", role=role, password_hash=hash_password(password, salt),
                        password_salt=base64.urlsafe_b64encode(salt).decode(), is_active=True)
            employee = Employee(employee_id="PUL-" + name, full_name="Synthetic " + name, email=user.email,
                                department="Test", designation="Analyst", employment_type="Full-Time",
                                date_of_joining=datetime.utcnow(), manager="Synthetic manager")
            db.add_all([user, employee])
            db.flush()
            ids[name] = (user.id, employee.id)
            if name != "unlinked":
                db.add(UserEmployeeLink(user_id=user.id, employee_id=employee.id))
        db.commit()
    clients = {}
    for name in ids:
        client = TestClient(app)
        response = client.post("/auth/login", json={"email": f"pulse-{name}@example.com", "password": password})
        assert response.status_code == 200, response.text
        clients[name] = client
    hr, admin, manager, emp, other, sixth, unlinked = [clients[n] for n in ("hr", "admin", "manager", "employee", "other", "sixth", "unlinked")]
    base = "/pulse/surveys"
    assert TestClient(app).get(base).status_code == 401
    access = emp.get("/pulse/access")
    assert access.headers["cache-control"] == "no-store"
    assert access.json()["minimum_responses"] == 5 and not access.json()["can_manage"]
    keys = [q["key"] for q in access.json()["questions"]]
    answers = {"answers": {key: 4 for key in keys}}
    deadline = (datetime.now(timezone.utc).date()+timedelta(days=5)).isoformat()
    payload = {"title":"Synthetic pulse", "description":"Voluntary feedback", "deadline":deadline}
    for client in (admin, manager, emp):
        assert client.post(base, json=payload).status_code == 403
    assert hr.post(base, json={**payload,"deadline":"2000-01-01"}).status_code == 400
    created = hr.post(base, json=payload)
    assert created.status_code == 201, created.text
    sid = created.json()["id"]
    url = base+f"/{sid}"
    assert emp.get(base).json() == []
    assert emp.get(base+"?status=Draft").json() == []
    assert hr.get(base+"?status=Draft").json()[0]["id"] == sid
    assert hr.get(base+"?my_response=actionable").json() == []
    assert emp.patch(url,json={"action":"open"}).status_code == 403
    assert emp.post(url+"/respond",json=answers).status_code == 404
    assert hr.patch(url,json={"action":"open"}).status_code == 200
    assert hr.patch(url,json={"action":"open"}).status_code == 409
    assert emp.get(base).json()[0]["can_submit"] is True
    assert emp.get(base+"?my_response=actionable").json()[0]["id"] == sid
    assert emp.get(base+"?my_response=submitted").json() == []
    assert emp.get(base+"?status=Closed&my_response=actionable").json() == []
    assert emp.get(base+"?my_response=invalid").status_code == 422
    assert unlinked.get(base).json() == []
    assert unlinked.post(url+"/respond",json=answers).status_code == 403
    with SessionLocal() as db:
        uid,eid = ids["unlinked"]
        db.add(UserEmployeeLink(user_id=uid,employee_id=eid))
        db.commit()
    assert unlinked.get(base).json() == []
    assert unlinked.post(url+"/respond",json=answers).status_code == 404
    assert hr.get(url+"/results").json() == {"status":"not_closed", "minimum_responses":5}
    for client in (admin, manager, emp):
        assert client.get(url+"/results").status_code == 403
    assert emp.post(url+"/respond",json={"answers":{keys[0]:5}}).status_code == 422
    assert emp.post(url+"/respond",json={"answers":{key:True for key in keys}}).status_code == 422
    assert emp.post(url+"/respond",json={**answers,"employee_id":ids["other"][1]}).status_code == 422
    def fail_aggregate(*args):
        raise RuntimeError("synthetic aggregate failure")
    event.listen(PulseAggregate, "before_update", fail_aggregate)
    try:
        with pytest.raises(RuntimeError, match="synthetic aggregate failure"):
            emp.post(url+"/respond",json=answers)
    finally:
        event.remove(PulseAggregate, "before_update", fail_aggregate)
    assert emp.get(base).json()[0]["submitted"] is False
    with SessionLocal() as db:
        assert db.get(PulseSurvey,sid).response_count == 0
        assert all(a.score_sum == 0 for a in db.query(PulseAggregate).filter_by(survey_id=sid))
    # Inconsistent synthetic counters or scores must not accept another response.
    with SessionLocal() as db:
        db.get(PulseSurvey,sid).response_count=1
        db.commit()
    bad=emp.post(url+"/respond",json=answers)
    assert bad.status_code==409 and bad.json()=={"detail":"Survey aggregate state is unavailable"}
    with SessionLocal() as db:
        db.get(PulseSurvey,sid).response_count=0
        first=db.query(PulseAggregate).filter_by(survey_id=sid).first()
        first.score_sum=1
        db.commit()
    assert emp.post(url+"/respond",json=answers).status_code==409
    with SessionLocal() as db:
        first=db.query(PulseAggregate).filter_by(survey_id=sid).first()
        first.score_sum=0
        db.commit()
    assert emp.get(base).json()[0]["submitted"] is False
    assert emp.post(url+"/respond",json=answers).status_code == 201
    assert emp.post(url+"/respond",json=answers).status_code == 409
    assert emp.get(base).json()[0]["submitted"] is True
    assert other.get(base).json()[0]["submitted"] is False
    assert emp.get(base+"?my_response=actionable").json() == []
    assert emp.get(base+"?my_response=submitted").json()[0]["id"] == sid
    assert other.get(base+"?my_response=submitted&employee_id="+str(ids["employee"][1])).json() == []
    assert hr.get(base+"?my_response=submitted").json() == []
    assert unlinked.get(base+"?my_response=actionable").json() == []
    assert "response_count" not in hr.get(base).json()[0]
    assert hr.patch(url,json={"action":"close"}).status_code == 200
    assert hr.get(url+"/results").json() == {"status":"suppressed","minimum_responses":5}
    assert other.get(base+"?my_response=actionable").json() == []
    assert emp.get(base+"?status=Closed&my_response=submitted").json()[0]["id"] == sid
    assert hr.patch(url,json={"action":"open"}).status_code == 409
    assert other.post(url+"/respond",json=answers).status_code == 409
    second = hr.post(base,json={**payload,"title":"Second pulse"}).json()["id"]
    second_url = base+f"/{second}"
    assert hr.patch(second_url,json={"action":"open"}).status_code == 200
    for client,rating in zip((hr,admin,manager,emp,other),(1,2,3,4,5)):
        response=client.post(second_url+"/respond",json={"answers":{key:rating for key in keys}})
        assert response.status_code == 201, response.text
    assert hr.get(second_url+"/results").json()["status"] == "not_closed"
    assert hr.patch(second_url,json={"action":"close"}).status_code == 200
    results=hr.get(second_url+"/results").json()
    assert results["response_count"] == 5 and results["eligible_count"] == 7
    assert results["response_rate"] == 71.4
    assert all(q["average"] == 3.0 for q in results["questions"])
    assert manager.get(second_url+"/results").status_code == 403
    with SessionLocal() as db:
        assert db.query(PulseEligibility).filter_by(survey_id=second,submitted=True).count() == 5
        assert all(a.score_sum == 15 for a in db.query(PulseAggregate).filter_by(survey_id=second))
        assert db.query(AuditLog).filter(AuditLog.module=="Pulse & Surveys").count() == 6
        assert db.query(AuditLog).filter(AuditLog.module=="Pulse & Surveys",AuditLog.actor_role!="hr").count() == 0

    # A closed report must never publish contradictory counts or out-of-range ratings.
    with SessionLocal() as db:
        row=db.get(PulseSurvey,second)
        row.response_count=6
        db.commit()
    bad=hr.get(second_url+"/results")
    assert bad.status_code==409 and bad.json()=={"detail":"Survey aggregate state is unavailable"}
    with SessionLocal() as db:
        db.get(PulseSurvey,second).response_count=5
        first=db.query(PulseAggregate).filter_by(survey_id=second).first()
        first.score_sum=26
        db.commit()
    assert hr.get(second_url+"/results").status_code==409
    with SessionLocal() as db:
        first=db.query(PulseAggregate).filter_by(survey_id=second).first()
        first.score_sum=15
        db.commit()
    assert hr.get(second_url+"/results").json()==results
