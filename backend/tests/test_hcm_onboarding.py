"""Isolated synthetic managed journey acceptance."""
import os,sys
from pathlib import Path
from datetime import datetime,timezone


def test_managed_journey_lifecycle(tmp_path):
    os.environ["DATABASE_URL"]="sqlite:///"+(tmp_path/"journey.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL","PEOPLEOS_ADMIN_PASSWORD","PEOPLEOS_MFA_TOTP_SECRET"):os.environ.pop(key,None)
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
    from main import app
    from database import SessionLocal
    from models import User,Employee,UserEmployeeLink,AttendanceReportingLink,OnboardingPlan,OnboardingJourneyAssignment,OnboardingJourneyTemplate
    from security import create_user_session,AUTH_COOKIE_NAME
    from fastapi.testclient import TestClient
    clients={};ids={};emps={}
    with SessionLocal() as db:
        for name,role in (("hr","hr"),("admin","admin"),("manager","manager"),("worker","employee"),("other","employee"),("legacy","manager")):
            u=User(email=name+"-journey@example.invalid",role=role,password_hash="fixture",password_salt="fixture")
            db.add(u);db.flush();ids[name]=u.id
            raw,_,_=create_user_session(db,u,commit=False)
            clients[name]=TestClient(app);clients[name].cookies.set(AUTH_COOKIE_NAME,raw)
            if role in ("manager","employee"):
                e=Employee(employee_id=name,full_name=name,email=u.email,department="Engineering" if name!="other" else "Finance",
                           designation="Engineer",employment_type="Full-Time",date_of_joining=datetime(2027,1,2),
                           manager="legacy-journey@example.invalid" if name=="worker" else None)
                db.add(e);db.flush();emps[name]=e.id;db.add(UserEmployeeLink(user_id=u.id,employee_id=e.id))
        db.add(AttendanceReportingLink(employee_id=emps["worker"],manager_user_id=ids["manager"]))
        db.commit()
    base="/hcm-core/v1/onboarding"
    hr=clients["hr"];worker=clients["worker"];manager=clients["manager"];other=clients["other"]
    tasks=[{"key":"SETUP","title":"Set up account","category":"Setup","due_day":1,"owner_role":"hr"},
           {"key":"LEARN","title":"Read handbook","category":"Culture","due_day":5,"owner_role":"employee","prerequisites":["SETUP"]},
           {"key":"REVIEW","title":"Manager review","category":"Milestone","due_day":30,"owner_role":"manager","prerequisites":["LEARN"]}]
    payload={"code":"ENG","expected_previous_revision":0,"name":"Engineering journey","department":"Engineering","job":"Engineer","tasks":tasks}
    assert TestClient(app).get(base+"/templates").status_code==401
    assert worker.post(base+"/templates",json=payload).status_code==403
    assert clients["admin"].get(base+"/templates").status_code==403
    cyclic=[{**tasks[0],"due_day":5,"prerequisites":["LEARN"]},tasks[1]]
    assert hr.post(base+"/templates",json={**payload,"tasks":cyclic}).status_code==422
    made=hr.post(base+"/templates",json=payload);assert made.status_code==201,made.text
    draft=made.json();assert draft["status"]=="Draft"
    assert hr.post(base+"/templates",json=payload).status_code==409
    p={"template_id":draft["id"],"employee_id":emps["worker"]}
    assert hr.post(base+"/preview",json=p).status_code==409
    pub=hr.post(base+f"/templates/{draft['id']}/publish");assert pub.json()["status"]=="Published",pub.text
    assert hr.post(base+"/preview",json={**p,"employee_id":emps["other"]}).status_code==409
    preview=hr.post(base+"/preview",json=p);assert preview.status_code==200,preview.text
    preview=preview.json();assert preview["tasks"][0]["due_date"]=="2027-01-03"
    request={**p,"request_key":"synthetic-journey-001","preview_digest":preview["preview_digest"]}
    assert hr.post(base+"/assign",json={**request,"preview_digest":"0"*64}).status_code==409
    res=hr.post(base+"/assign",json=request);assert res.status_code==201,res.text
    plan_id=res.json()["plan_id"]
    assert hr.post(base+"/assign",json=request).json()["replayed"] is True
    assert hr.post(base+"/assign",json={**request,"request_key":"synthetic-journey-002"}).status_code==409
    assert hr.post(base+"/assign",json={**request,"employee_id":emps["other"]}).status_code==409
    plan=worker.get("/onboarding").json()[0];assert plan["id"]==plan_id
    assert plan["journey"]["revision"]==1
    ids_by_key={x["key"]:int(tid) for tid,x in plan["journey"]["tasks"].items()}
    manager_plan=manager.get("/onboarding").json()[0]
    assert manager_plan["id"]==plan_id
    assert {x["key"]:x["can_update"] for x in manager_plan["journey"]["tasks"].values()}=={"SETUP":False,"LEARN":False,"REVIEW":True}
    assert {x["key"]:x["can_update"] for x in plan["journey"]["tasks"].values()}=={"SETUP":False,"LEARN":True,"REVIEW":False}
    assert clients["legacy"].get("/onboarding").json()==[]
    assert clients["admin"].get("/onboarding").json()==[]
    assert other.get("/onboarding").json()==[]
    assert other.get(f"/onboarding/{emps['worker']}").status_code==403
    assert manager.get(f"/onboarding/{emps['worker']}").status_code==200
    assert manager.get("/onboarding/summary").json()["total_plans"]==1
    def toggle(client,key,value=True):
        return client.patch(f"/onboarding/tasks/{ids_by_key[key]}",json={"is_completed":value})
    assert toggle(worker,"SETUP").status_code==403
    assert toggle(worker,"LEARN").status_code==409
    assert toggle(hr,"SETUP").status_code==200
    assert toggle(manager,"REVIEW").status_code==409
    assert toggle(worker,"LEARN").status_code==200
    assert toggle(manager,"REVIEW").status_code==200
    assert worker.get("/onboarding").json()[0]["progress"]==100
    assert toggle(hr,"SETUP",False).status_code==409
    assert toggle(manager,"REVIEW",False).status_code==200
    assert toggle(worker,"LEARN",False).status_code==200
    assert toggle(hr,"SETUP",False).status_code==200
    assert hr.patch(f"/onboarding/tasks/{ids_by_key['SETUP']}",json={"title":"Changed"}).status_code==409
    assert hr.delete(f"/onboarding/tasks/{ids_by_key['SETUP']}").status_code==409
    assert hr.delete(f"/onboarding/{plan_id}").status_code==409
    assert hr.post(f"/onboarding/{emps['worker']}/tasks",json={"phase":"day_30","title":"Extra"}).status_code==409
    assert hr.put("/people-friction/dependencies",json={"prerequisite_id":ids_by_key["SETUP"],"dependent_id":ids_by_key["LEARN"]}).status_code==409
    assert hr.get(f"/people-friction/dependencies/{ids_by_key['SETUP']}").status_code==409
    assert hr.put(f"/people-friction/actions/onboarding_task:{ids_by_key['SETUP']}",json={"status":"open"}).status_code==409
    assert clients["admin"].put(f"/people-friction/actions/onboarding_task:{ids_by_key['SETUP']}",json={"status":"open"}).status_code==409
    assert clients["legacy"].put(f"/people-friction/actions/onboarding_task:{ids_by_key['SETUP']}",json={"status":"open"}).status_code==403
    revised=hr.post(base+"/templates",json={**payload,"expected_previous_revision":1,"name":"Revision two"})
    assert revised.status_code==201,revised.text
    assert hr.post(base+f"/templates/{revised.json()['id']}/publish").status_code==200
    assert hr.post(base+"/preview",json=p).status_code==409
    assert worker.get("/onboarding").json()[0]["journey"]["revision"]==1
    with SessionLocal() as db:
        assert db.query(OnboardingPlan).count()==1 and db.query(OnboardingJourneyAssignment).count()==1
        assert db.get(OnboardingJourneyTemplate,draft["id"]).status=="Archived"
        db.delete(db.get(AttendanceReportingLink,emps["worker"]));db.commit()
    assert manager.get("/onboarding").json()==[]
    assert toggle(manager,"REVIEW").status_code==403
