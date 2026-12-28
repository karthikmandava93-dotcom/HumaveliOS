"""Synthetic concurrent review and legacy-client compatibility."""
import base64
import os
import sys
from pathlib import Path
from datetime import datetime


def test_action_versions(tmp_path):
    os.environ["DATABASE_URL"]="sqlite:///"+(tmp_path/"friction_action.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL","PEOPLEOS_ADMIN_PASSWORD","PEOPLEOS_MFA_TOTP_SECRET"):
        os.environ.pop(key,None)
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
    from main import app,hash_password
    from database import SessionLocal
    from models import AuditLog,Candidate,PeopleFrictionAction,User
    from fastapi.testclient import TestClient
    salt=b"synthetic-action"
    password="Synthetic!Action9"
    with SessionLocal() as db:
        db.add(User(email="synthetic-action@example.com",role="hr",is_active=True,
                    password_hash=hash_password(password,salt),password_salt=base64.urlsafe_b64encode(salt).decode()))
        candidate=Candidate(candidate_id="SYN-ACTION",full_name="Synthetic applicant",email="synthetic-action-candidate@example.com",
                            role="Analyst",department="Test",source="Direct",stage="Screening",applied_date=datetime.utcnow())
        db.add(candidate)
        db.flush()
        finding=f"candidate_stage:{candidate.id}"
        db.commit()
    client=TestClient(app)
    assert client.post("/auth/login",json={"email":"synthetic-action@example.com","password":password}).status_code == 200
    url="/people-friction/actions/"+finding
    first=client.put(url,json={"status":"open","owner":"Synthetic owner A","expected_updated_at":None})
    assert first.status_code == 200, first.text
    first_version=first.json()["updated_at"]
    assert client.put(url,json={"status":"resolved","expected_updated_at":None}).status_code == 409
    second=client.put(url,json={"status":"in_progress","owner":"Synthetic owner B","expected_updated_at":first_version})
    assert second.status_code == 200, second.text
    assert second.json()["updated_at"] != first_version
    assert client.put(url,json={"status":"resolved","expected_updated_at":first_version}).status_code == 409
    with SessionLocal() as db:
        row=db.query(PeopleFrictionAction).filter_by(finding_id=finding).one()
        assert row.status == "in_progress" and row.owner == "Synthetic owner B"
        assert db.query(AuditLog).filter_by(action="FRICTION_ACTION_UPDATED").count()==2
    # Preserve callers that have not adopted the optional version field.
    assert client.put(url,json={"status":"resolved"}).status_code==200

    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    from sqlalchemy import event
    from models import Employee,OnboardingPlan,OnboardingTask,FrictionTaskDependency
    with SessionLocal() as db:
        employee=Employee(employee_id="SYN-DEPENDENCY",full_name="Synthetic colleague",email="synthetic-dependency@example.com",
                          department="Test",designation="Analyst",employment_type="Full-Time",date_of_joining=datetime.utcnow())
        db.add(employee)
        db.flush()
        plan=OnboardingPlan(employee_id=employee.id,role_title="Analyst",department="Test")
        db.add(plan)
        db.flush()
        one=OnboardingTask(plan_id=plan.id,phase="30",title="Synthetic prerequisite")
        two=OnboardingTask(plan_id=plan.id,phase="30",title="Synthetic dependent")
        db.add_all([one,two])
        db.flush()
        a,b=one.id,two.id
        db.commit()
    second_client=TestClient(app,raise_server_exceptions=False)
    assert second_client.post("/auth/login",json={"email":"synthetic-action@example.com","password":password}).status_code==200
    path="/people-friction/dependencies"
    barrier=Barrier(2)
    def link(c,first,second):
        barrier.wait(timeout=5)
        return c.put(path,json={"prerequisite_id":first,"dependent_id":second}).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        one=pool.submit(link,client,a,b)
        two=pool.submit(link,second_client,b,a)
        assert sorted([one.result(timeout=20),two.result(timeout=20)]) == [200,409]
    with SessionLocal() as db:
        edge=db.query(FrictionTaskDependency).one()
        first,second=edge.prerequisite_id,edge.dependent_id
    def fail_audit(*args):
        if args[-1].action=="FRICTION_DEPENDENCY_REMOVED":
            raise RuntimeError("synthetic dependency audit failure")
    event.listen(AuditLog,"before_insert",fail_audit)
    try:
        assert second_client.delete(path+f"/{first}/{second}").status_code==500
    finally:
        event.remove(AuditLog,"before_insert",fail_audit)
    with SessionLocal() as db:
        assert db.query(FrictionTaskDependency).count()==1
    assert client.delete(path+f"/{first}/{second}").json()=={"removed":True}
    assert client.delete(path+f"/{first}/{second}").json()=={"removed":False}
