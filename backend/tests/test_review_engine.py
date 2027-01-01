"""Synthetic 360 cycle and access/privacy regression."""
import base64
import os
import sys
from datetime import datetime, date, timedelta
from pathlib import Path


def test_review_engine(tmp_path):
    os.environ["DATABASE_URL"]="sqlite:///"+(tmp_path/"review.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL","PEOPLEOS_ADMIN_PASSWORD","PEOPLEOS_MFA_TOTP_SECRET"):
        os.environ.pop(key,None)
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
    from main import app,hash_password
    from database import SessionLocal
    from models import AuditLog,Employee,User,UserEmployeeLink,PerformanceGoal,PerformanceKeyResult,PerformanceObjective,PerformanceCheckIn
    from review_models import ReviewAssignment,ReviewEvidenceDraft,ReviewSubject
    from fastapi.testclient import TestClient
    from sqlalchemy import event
    import review_engine_router
    password="Synthetic!Review9";salt=b"synthetic-review"
    ids={}; emps={};today=date.today()
    with SessionLocal() as db:
        for name,role in (("hr","hr"),("admin","admin"),("subject","employee"),("peer","employee"),("outsider","employee")):
            u=User(email=name+"-review@example.com",role=role,is_active=True,password_hash=hash_password(password,salt),
                   password_salt=base64.urlsafe_b64encode(salt).decode())
            db.add(u);db.flush();ids[name]=u.id
            if role in ("hr","admin"):continue
            e=Employee(employee_id="REV-"+name,full_name="Synthetic "+name,email=u.email,department="Test",designation="Analyst",
                       employment_type="Full-Time",date_of_joining=datetime.utcnow()-timedelta(days=365))
            db.add(e);db.flush();emps[name]=e.id;db.add(UserEmployeeLink(user_id=u.id,employee_id=e.id))
        o=PerformanceObjective(title="Synthetic",cycle="Test");db.add(o);db.flush()
        g=PerformanceGoal(employee_id=emps["subject"],title="Synthetic",cycle="Test",due_date=datetime.utcnow(),status="In Progress")
        db.add(g);db.flush()
        kr=PerformanceKeyResult(objective_id=o.id,goal_id=g.id,metric="Units",target=20,actual=19);db.add(kr);db.flush()
        for key,days,official in [("in-period",5,3),("out-period",30,2)]:
            db.add(PerformanceCheckIn(key_result_id=kr.id,submitted_by=ids["subject"],submitter_role="employee",
                 request_key=key,reported_actual=4,official_actual_at_submission=official,target_at_submission=10,
                 confidence="On track",note=key,created_at=datetime.combine(today-timedelta(days=days),datetime.min.time())))
        db.commit()
    clients={}
    for name in ids:
        c=TestClient(app,raise_server_exceptions=False)
        assert c.post("/auth/login",json={"email":name+"-review@example.com","password":password}).status_code==200
        clients[name]=c
    hr,admin,subject,peer,outsider=(clients[k] for k in ("hr","admin","subject","peer","outsider"))
    path="/review-engine"
    assert TestClient(app).get(path+"/mine").status_code==401
    assert admin.get(path+"/cycles").status_code==403
    assert subject.get(path+"/directory").status_code==403
    payload={"title":"Synthetic quarterly review","period_start":str(today-timedelta(days=10)),
             "period_end":str(today-timedelta(days=1)),"deadline":str(today+timedelta(days=7))}
    result=hr.post(path+"/cycles",json=payload);assert result.status_code==201,result.text
    cycle=result.json();root=path+"/cycles/"+str(cycle["id"])
    def assign(name,rel,version):
        return hr.post(root+"/assignments",json={"expected_version":version,"employee_id":emps["subject"],
                         "reviewer_user_id":ids[name],"relationship":rel})
    assert assign("peer","Self",1).status_code==422
    a=assign("subject","Self",1);assert a.status_code==201,a.text
    s=a.json()["subject_id"];own=a.json()["assignment"]["id"]
    assert assign("peer","Peer",1).status_code==409
    b=assign("peer","Peer",2);assert b.status_code==201,b.text
    p=b.json()["assignment"]["id"]
    assert not peer.get(path+"/mine").json()["assignments"]
    assert hr.post(root+"/transition",json={"expected_version":3,"action":"Open"}).status_code==200
    assert subject.get(path+"/mine").json()["assignments"][0]["id"]==own
    assert peer.get(path+"/mine").json()["assignments"][0]["id"]==p
    assert subject.get(path+"/subjects/"+str(s)).status_code==403
    assert outsider.get(path+"/mine").json()["assignments"]==[]
    f={"strengths":"Confidential peer strength","growth":"Synthetic improvement","evidence":"Synthetic observation"}
    peer_submit=path+"/assignments/"+str(p)+"/submit"
    assert outsider.post(peer_submit,json=f).status_code==404
    assert subject.post(peer_submit,json=f).status_code==404
    def audit_failure(*args):
        if args[-1].action=="REVIEW_FEEDBACK_SUBMITTED":raise RuntimeError("Synthetic audit failure")
    event.listen(AuditLog,"before_insert",audit_failure)
    try:assert peer.post(peer_submit,json=f).status_code==500
    finally:event.remove(AuditLog,"before_insert",audit_failure)
    assert peer.post(peer_submit,json=f).status_code==200
    assert peer.post(peer_submit,json=f).status_code==200
    assert peer.post(peer_submit,json={**f,"growth":"Changed"}).status_code==409
    assert "Confidential peer strength" not in subject.get(path+"/mine").text
    assert hr.post(root+"/transition",json={"expected_version":4,"action":"Closed"}).status_code==422
    assert hr.post(root+"/transition",json={"expected_version":4,"action":"Closed","reason":"Self feedback outstanding"}).status_code==200
    assert subject.post(path+"/assignments/"+str(own)+"/submit",json=f).status_code==409
    sub=path+"/subjects/"+str(s)
    assert outsider.post(sub+"/draft",json={"expected_version":1}).status_code==403
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    competing=TestClient(app,raise_server_exceptions=False)
    assert competing.post("/auth/login",json={"email":"hr-review@example.com","password":password}).status_code==200
    barrier=Barrier(2)
    def attempt(client):
        barrier.wait(timeout=5)
        return client.post(sub+"/draft",json={"expected_version":1})
    with ThreadPoolExecutor(max_workers=2) as pool:
        results=list(pool.map(attempt,(hr,competing)))
    assert sorted(r.status_code for r in results)==[201,409], [r.text for r in results]
    response=next(r for r in results if r.status_code==201)
    with SessionLocal() as db:
        assert db.query(ReviewEvidenceDraft).filter_by(subject_id=s).count()==1
    draft=response.json()["draft"];assert draft["ai_enabled"] is False
    assert draft["mode"]=="rules_v2"
    assert draft["evidence"]["synthesis"]["inference_reason"]=="provider_not_enabled"
    assert draft["evidence"]["check_ins_total"]==1
    assert draft["evidence"]["check_ins"][0]["official_actual"]==3
    assert "out-period" not in str(draft["evidence"])
    assert "Confidential peer strength" not in draft["draft_text"]
    assert "feedback:"+str(p) in draft["draft_text"]
    assert subject.get(path+"/mine").json()["released"]==[]
    release={"expected_version":2,"draft_revision":1,"summary":"Human-reviewed summary","privacy_confirmed":True}
    assert hr.post(sub+"/release",json={**release,"privacy_confirmed":False}).status_code==422
    assert hr.post(sub+"/release",json={**release,"summary":draft["draft_text"]}).status_code==422
    assert hr.post(sub+"/release",json=release).status_code==200
    assert subject.get(path+"/mine").json()["released"][0]["summary"]=="Human-reviewed summary"
    # A subject promoted to HR must still not access their own confidential feedback.
    with SessionLocal() as db:
        db.get(User,ids["subject"]).role="hr"
        db.commit()
    promoted=TestClient(app)
    assert promoted.post("/auth/login",json={"email":"subject-review@example.com","password":password}).status_code==200
    assert promoted.get(sub).status_code==403
    assert promoted.get(path+"/mine").json()["released"][0]["summary"]=="Human-reviewed summary"
    assert peer.get(path+"/mine").json()["released"]==[]
    assert hr.post(sub+"/draft",json={"expected_version":3}).status_code==409
    with SessionLocal() as db:
        assert db.query(ReviewAssignment).filter(ReviewAssignment.submitted_at.is_not(None)).count()==1
        assert db.query(ReviewEvidenceDraft).count()==1
        assert db.query(ReviewSubject).count()==1
        assert db.query(AuditLog).filter_by(action="REVIEW_FEEDBACK_SUBMITTED").count()==1
