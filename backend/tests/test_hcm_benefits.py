"""Synthetic benefit revision, eligibility and approval workflow acceptance."""
import os,sys
from pathlib import Path
from datetime import date,datetime,timezone,timedelta


def test_benefits_lifecycle(tmp_path):
    os.environ["DATABASE_URL"]="sqlite:///"+(tmp_path/"benefits.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL","PEOPLEOS_ADMIN_PASSWORD","PEOPLEOS_MFA_TOTP_SECRET"):os.environ.pop(key,None)
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
    from main import app
    from database import SessionLocal
    from models import User,Employee,UserEmployeeLink,BenefitPlan,BenefitEnrollment,BenefitEnrollmentEvent
    from security import create_user_session,AUTH_COOKIE_NAME
    from fastapi.testclient import TestClient
    clients={};ids={};emps={}
    with SessionLocal() as db:
        for name,role in (("author","hr"),("reviewer","hr"),("employee","employee"),("other","employee"),("manager","manager"),("unlinked","employee")):
            u=User(email=f"benefit-{name}@example.invalid",role=role,password_hash="fixture",password_salt="fixture",is_active=True)
            db.add(u);db.flush();ids[name]=u.id
            token,_,_=create_user_session(db,u,commit=False)
            clients[name]=TestClient(app);clients[name].cookies.set(AUTH_COOKIE_NAME,token)
            e=Employee(employee_id="B-"+name,full_name="Synthetic "+name,email=u.email,department="Finance" if name=="other" else "Engineering",
                       designation="Analyst",employment_type="Full-Time",date_of_joining=datetime.utcnow())
            db.add(e);db.flush();emps[name]=e.id
            if name!="unlinked":db.add(UserEmployeeLink(user_id=u.id,employee_id=e.id))
        db.commit()
    author,reviewer,emp,other,manager,unlinked=[clients[n] for n in ("author","reviewer","employee","other","manager","unlinked")]
    root="/hcm-core/v1/benefits";plans=root+"/plans";eligible=root+"/eligible";mine=root+"/mine";enrollments=root+"/enrollments"
    assert TestClient(app).get(plans).status_code==401
    assert emp.get(plans).status_code==403 and emp.get(enrollments).status_code==403
    assert unlinked.get(eligible).status_code==403
    assert author.get(root+"/access").json()=={"schema_version":"1.0","can_manage":True,"can_enroll":True}
    today=datetime.now(timezone.utc).date();year=today.year;end=date(year,12,31)
    payload={"code":"WELLBEING","plan_year":year,"expected_previous_revision":0,"name":"Synthetic wellbeing plan","category":"Wellbeing",
             "description":"Synthetic employer-approved program.","department":"Engineering","job":"Analyst","employment_type":"Full-Time",
             "enrollment_start":today.isoformat(),"enrollment_end":min(end,today+timedelta(days=7)).isoformat(),
             "effective_start":date(year,1,1).isoformat(),"effective_end":end.isoformat()}
    assert emp.post(plans,json=payload).status_code==403
    assert author.post(plans,json={**payload,"effective_end":date(year+1,1,1).isoformat()}).status_code==422
    r=author.post(plans,json=payload);assert r.status_code==201,r.text
    p1=r.json()["id"];assert r.json()["status"]=="Draft"
    assert author.post(plans,json=payload).status_code==409
    assert emp.get(eligible).json()["items"]==[]
    req=lambda client,plan,rev:client.post(plans+f"/{plan}/request",json={"expected_revision":rev,"confirmed":True})
    assert req(emp,p1,1).status_code==404
    assert author.post(plans+f"/{p1}/transition",json={"expected_revision":1,"action":"publish"}).status_code==200
    assert other.get(eligible).json()["items"]==[]
    assert req(other,p1,1).status_code==404
    assert emp.get(eligible).json()["items"][0]["can_request"] is True
    res=req(emp,p1,1);assert res.status_code==201,res.text
    e1=res.json()["id"];assert res.json()["status"]=="Pending" and res.json()["version"]==1
    assert req(emp,p1,1).status_code==409
    assert other.get(mine).json()["items"]==[]
    def decide(client,id,version,action):return client.post(enrollments+f"/{id}/decision",json={"expected_version":version,"action":action,"reason":"Synthetic independently reviewed"})
    def withdraw(client,id,version):return client.post(enrollments+f"/{id}/withdraw",json={"expected_version":version,"confirmed":True})
    assert withdraw(other,e1,1).status_code==404
    assert decide(emp,e1,1,"Approve").status_code==403
    assert decide(reviewer,e1,1,"Approve").status_code==200
    assert emp.get(mine).json()["items"][0]["status"]=="Approved"
    assert emp.get(eligible).json()["items"][0]["can_request"] is False
    own=req(author,p1,1);assert own.status_code==201,own.text
    assert decide(author,own.json()["id"],1,"Approve").status_code==403
    assert decide(reviewer,own.json()["id"],1,"Approve").status_code==200
    pending=req(manager,p1,1);assert pending.status_code==201,pending.text
    pending_id=pending.json()["id"]
    second=author.post(plans,json={**payload,"expected_previous_revision":1,"name":"Synthetic revised wellbeing"})
    assert second.status_code==201,second.text;p2=second.json()["id"]
    assert author.post(plans+f"/{p2}/transition",json={"expected_revision":2,"action":"publish"}).status_code==200
    assert emp.get(mine).json()["items"][0]["plan_status"]=="Archived"
    assert req(emp,p2,2).status_code==409
    assert decide(reviewer,pending_id,1,"Approve").status_code==409
    assert withdraw(manager,pending_id,1).status_code==200
    current=req(manager,p2,2);assert current.status_code==201,current.text
    with SessionLocal() as db:
        db.get(Employee,emps["manager"]).department="Finance";db.commit()
    assert decide(reviewer,current.json()["id"],1,"Approve").status_code==409
    assert decide(reviewer,current.json()["id"],1,"Reject").status_code==200
    assert decide(reviewer,e1,2,"Cancel").status_code==200
    repeat=req(emp,p2,2);assert repeat.status_code==201,repeat.text
    assert decide(reviewer,repeat.json()["id"],0,"Approve").status_code==422
    assert decide(reviewer,repeat.json()["id"],1,"Reject").status_code==200
    repeat2=req(emp,p2,2);assert repeat2.status_code==201,repeat2.text
    assert withdraw(emp,repeat2.json()["id"],1).status_code==200
    assert author.post(plans+f"/{p2}/transition",json={"expected_revision":2,"action":"archive"}).status_code==200
    assert emp.get(eligible).json()["items"]==[]
    assert req(emp,p2,2).status_code==404
    assert len(emp.get(mine).json()["items"])==3
    assert len(author.get(enrollments+"?status=Approved").json()["items"])==1
    with SessionLocal() as db:
        rows=db.query(BenefitEnrollment).all()
        assert all(db.query(BenefitEnrollmentEvent).filter_by(enrollment_id=e.id).count()==e.version for e in rows)
        assert db.query(BenefitPlan).filter_by(status="Published").count()==0
        assert db.get(Employee,emps["employee"]).is_active and db.get(User,ids["employee"]).is_active
