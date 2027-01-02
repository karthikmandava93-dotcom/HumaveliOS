"""Synthetic policy retrieval authorization, evidence and revision isolation."""
import os,sys
from pathlib import Path
from datetime import datetime,timezone,timedelta


def test_policy_knowledge(tmp_path,monkeypatch):
    os.environ["DATABASE_URL"]="sqlite:///"+(tmp_path/"knowledge.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL","PEOPLEOS_ADMIN_PASSWORD","PEOPLEOS_MFA_TOTP_SECRET"):os.environ.pop(key,None)
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
    from main import app
    from database import SessionLocal
    from models import User,Employee,UserEmployeeLink,PolicyAcknowledgement
    from security import create_user_session,AUTH_COOKIE_NAME
    from fastapi.testclient import TestClient
    clients={};ids={}
    with SessionLocal() as db:
        for name,role in (("hr","hr"),("employee","employee"),("unlinked","employee"),("manager","manager")):
            u=User(email=f"knowledge-{name}@example.invalid",role=role,password_hash="fixture",password_salt="fixture",is_active=True)
            db.add(u);db.flush();ids[name]=u.id
            raw,_,_=create_user_session(db,u,commit=False)
            clients[name]=TestClient(app);clients[name].cookies.set(AUTH_COOKIE_NAME,raw)
            if name!="hr":
                e=Employee(employee_id="KN-"+name,full_name="Synthetic "+name,email=u.email,department="Operations",
                           designation="Analyst",employment_type="Full-Time",date_of_joining=datetime.utcnow())
                db.add(e);db.flush()
                if name!="unlinked":db.add(UserEmployeeLink(user_id=u.id,employee_id=e.id))
        db.commit()
    hr=clients["hr"];emp=clients["employee"];unlinked=clients["unlinked"];manager=clients["manager"]
    url="/compliance/knowledge/v1/search";policies="/compliance/policies"
    def ask(client,question):return client.post(url,json={"question":question})
    assert ask(TestClient(app),"emergency leave").status_code==401
    assert ask(unlinked,"emergency leave").status_code==403
    due=(datetime.now(timezone.utc).date()+timedelta(days=10)).isoformat()
    def create(code,title,body,publish=False):
        r=hr.post(policies,json={"code":code,"title":title,"category":"Employee guidance","body":body,"due_date":due})
        assert r.status_code==201,r.text
        policy=r.json()
        if publish:
            r=hr.patch(policies+"/"+str(policy["id"]),json={"action":"publish"})
            assert r.status_code==200,r.text
        return policy["id"]
    old=create("LEAVE","Emergency leave policy","Obsolete emergency leave carryover reference.",True)
    assert emp.post(policies+"/"+str(old)+"/acknowledge",json={"acknowledged":True}).status_code==201
    body=("General introductory text. "*35)+"\nEmergency leave requests must be submitted through the employee portal. HR reviews supporting information.\n"+"Administrative notes. "*25
    current=create("LEAVE","Emergency leave policy",body,True)
    draft=create("DRAFT_ONLY","Confidential draft guidance","Draft-only flamingo teleportation. Emergency leave draft exception.")
    other=create("SECURITY","Security guidance","Report lost devices to the service desk.",True)
    for client in (hr,emp,manager):
        r=ask(client,"How do I submit emergency leave?")
        assert r.status_code==200,r.text
        assert r.headers["cache-control"]=="no-store"
        result=r.json()
        assert result["mode"]=="extractive_rules_v1" and result["scope"]=="current_published_only"
        assert result["status"]=="matches" and [x["policy_id"] for x in result["items"]]==[current]
        item=result["items"][0]
        assert item["revision"]==2 and item["code"]=="LEAVE" and item["match_type"]=="passage_match"
        assert "Emergency leave requests must be submitted" in item["excerpt"]
        assert body[item["excerpt_start"]:item["excerpt_end"]]==item["excerpt"]
        assert len(item["excerpt"])<=560
        assert "Obsolete" not in r.text and "Draft-only" not in r.text
        assert ask(client,"flamingo teleportation").json()["status"]=="no_match"
        assert ask(client,"obsolete carryover").json()["status"]=="no_match"
        assert ask(client,"how is the policy").json()["status"]=="refine_query"
    assert emp.post(url,json={"question":"emergency leave","scope":"all"}).status_code==422
    assert ask(emp,"x"*301).status_code==422
    assert ask(emp,"Report lost devices").json()["items"][0]["policy_id"]==other
    with SessionLocal() as db:
        assert db.query(PolicyAcknowledgement).count()==1
        link=db.query(UserEmployeeLink).filter_by(user_id=ids["employee"]).first();db.delete(link);db.commit()
    assert ask(emp,"emergency leave").status_code==403
    assert hr.patch(policies+"/"+str(current),json={"action":"archive"}).status_code==200
    assert ask(hr,"emergency leave").json()["status"]=="no_match"
    # A bounded candidate set must not pretend to be a complete answer.
    create("FIRST_GUIDE","Travel guide","Travel reimbursement details.",True)
    create("SECOND_GUIDE","Travel procedure","Travel reimbursement procedure.",True)
    import compliance_router
    monkeypatch.setattr(compliance_router,"KNOWLEDGE_CANDIDATE_LIMIT",1)
    assert ask(hr,"travel reimbursement").json()["status"]=="refine_query"
