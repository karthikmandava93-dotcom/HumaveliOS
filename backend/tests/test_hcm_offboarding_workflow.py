"""Synthetic-only offboarding routing and deadline workflow tests."""
import os,sys
from pathlib import Path
from datetime import date,datetime,timedelta


def test_exit_workflow(tmp_path):
    os.environ["DATABASE_URL"]="sqlite:///"+(tmp_path/"workflow.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL","PEOPLEOS_ADMIN_PASSWORD","PEOPLEOS_MFA_TOTP_SECRET"):os.environ.pop(key,None)
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
    from main import app
    from database import SessionLocal
    from models import User,Employee,UserEmployeeLink,AttendanceReportingLink,HROffboardingCase,HROffboardingClearance,HROffboardingEvent
    from security import create_user_session,AUTH_COOKIE_NAME
    from fastapi.testclient import TestClient
    clients={};ids={};emps={}
    with SessionLocal() as db:
        for name,role in (("author","hr"),("manager","manager"),("replacement","manager"),("worker","employee"),("other","employee")):
            user=User(email=f"workflow-{name}@example.invalid",role=role,password_hash="fixture",password_salt="fixture",is_active=True)
            db.add(user);db.flush();ids[name]=user.id
            raw,_,_=create_user_session(db,user,commit=False)
            clients[name]=TestClient(app);clients[name].cookies.set(AUTH_COOKIE_NAME,raw)
            employee=Employee(employee_id="WF-"+name,full_name="Synthetic "+name,email=user.email,department="Operations",
                              designation="Analyst",employment_type="Full-Time",date_of_joining=datetime.utcnow()-timedelta(days=365))
            db.add(employee);db.flush();emps[name]=employee.id;db.add(UserEmployeeLink(user_id=user.id,employee_id=employee.id))
        db.add(AttendanceReportingLink(employee_id=emps["worker"],manager_user_id=ids["manager"]))
        db.commit()
    hr=clients["author"];worker=clients["worker"];manager=clients["manager"];replacement=clients["replacement"]
    root="/hr-offboarding"
    queue=root+"/workflow/v1"
    assert TestClient(app).get(queue).status_code==401
    assert worker.get(queue).status_code==403 and manager.get(queue).status_code==403
    def create_for(name,days):
        result=hr.post(root+"/cases",json={"employee_id":emps[name],"separation_type":"Resignation",
                      "notice_date":(date.today()-timedelta(days=30)).isoformat(),"last_day":(date.today()+timedelta(days=days)).isoformat()})
        assert result.status_code==201,result.text
        return result.json()["id"]
    later=create_for("other",20);case=create_for("worker",-1)
    path=root+"/cases/"+str(case)
    preview_url=path+"/workflow/v1/preview";confirm_url=path+"/workflow/v1/confirm"
    assert worker.get(preview_url).status_code==403
    assert manager.get(preview_url).status_code==403
    page=hr.get(queue+"?limit=1").json()
    assert page["has_more"] is True and page["items"][0]["case_id"]==case
    assert hr.get(queue+"?limit=1&offset=1").json()["items"][0]["case_id"]==later
    attention=page["items"][0]
    assert attention["deadline_state"]=="past_last_day" and attention["days_remaining"]==-1
    assert attention["unassigned_clearances"]==5 and attention["letters_outstanding"]==2
    detail=hr.get(path).json()
    asset=next(c for c in detail["clearances"] if c["category"]=="Asset return")
    manual=hr.post(path+f"/clearances/{asset['id']}/assign",json={"expected_version":detail["version"],"owner_id":ids["author"]})
    assert manual.status_code==200,manual.text
    before=hr.get(path).json()
    preview=hr.get(preview_url)
    assert preview.status_code==200,preview.text
    p=preview.json()
    assert hr.get(path).json()==before
    assert {s["category"]:s["owner_id"] for s in p["suggestions"]}=={"Knowledge transfer":ids["manager"],"Exit interview":ids["author"]}
    assert set(p["manual_clearances"])=={"Access revocation","Full and final settlement"}
    body={"expected_version":p["version"],"preview_digest":p["preview_digest"]}
    assert worker.post(confirm_url,json=body).status_code==403
    with SessionLocal() as db:
        link=db.get(AttendanceReportingLink,emps["worker"]);link.manager_user_id=ids["replacement"];db.commit()
    assert hr.post(confirm_url,json=body).status_code==409
    assert hr.get(path).json()==before
    fresh=hr.get(preview_url).json()
    assert next(s for s in fresh["suggestions"] if s["category"]=="Knowledge transfer")["owner_id"]==ids["replacement"]
    result=hr.post(confirm_url,json={"expected_version":fresh["version"],"preview_digest":fresh["preview_digest"]})
    assert result.status_code==200,result.text
    assert result.json()["routed_count"]==2
    assert hr.post(confirm_url,json=body).status_code==409
    updated=hr.get(path).json()
    assert updated["version"]==before["version"]+1
    assert {c["category"]:c["owner_id"] for c in updated["clearances"]}=={"Knowledge transfer":ids["replacement"],"Asset return":ids["author"],
                 "Access revocation":None,"Full and final settlement":None,"Exit interview":ids["author"]}
    assert manager.get(path).status_code==404
    scoped=replacement.get(path).json()
    assert len(scoped["clearances"])==1 and "separation_type" not in scoped and "feedback" not in scoped
    assert hr.get(preview_url).json()["suggestions"]==[]
    assert hr.get(queue).json()["items"][0]["unassigned_clearances"]==2
    with SessionLocal() as db:
        assert db.query(HROffboardingEvent).filter_by(case_id=case,action="WORKFLOW_ROUTED").count()==1
        assert db.get(Employee,emps["worker"]).is_active and db.get(User,ids["worker"]).is_active
        assert db.get(HROffboardingCase,case).status=="Open"
        db.get(User,ids["replacement"]).is_active=False;db.commit()
    assert hr.get(queue).json()["items"][0]["unavailable_owners"]==1
    assert hr.get(preview_url).json()["suggestions"]==[]
