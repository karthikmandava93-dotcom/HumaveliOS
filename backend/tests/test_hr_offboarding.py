"""Synthetic offboarding authorization and lifecycle regression."""
import os,sys,base64
from pathlib import Path
from datetime import datetime,date,timedelta
import pytest

def test_offboarding(tmp_path):
    os.environ["DATABASE_URL"]="sqlite:///"+(tmp_path/"exit.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL","PEOPLEOS_ADMIN_PASSWORD","PEOPLEOS_MFA_TOTP_SECRET"):os.environ.pop(key,None)
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
    from main import app,hash_password
    from database import SessionLocal
    from models import User,Employee,UserEmployeeLink,AuditLog,HROffboardingEvent
    from fastapi.testclient import TestClient
    from sqlalchemy import event
    ids={};emps={};password="Synthetic!Exit9";salt=b"synthetic-exit-01"
    with SessionLocal() as db:
        for name,role in (("author","hr"),("reviewer","hr"),("manager","manager"),("owner","employee"),("other","employee")):
            u=User(email=f"exit-{name}@example.com",role=role,password_hash=hash_password(password,salt),password_salt=base64.urlsafe_b64encode(salt).decode(),is_active=True)
            e=Employee(employee_id=f"EXIT-{name}",full_name=f"Synthetic {name}",email=u.email,department="Operations",designation="Analyst",employment_type="Full-Time",date_of_joining=datetime.utcnow()-timedelta(days=365))
            db.add_all([u,e]);db.flush();ids[name]=u.id;emps[name]=e.id;db.add(UserEmployeeLink(user_id=u.id,employee_id=e.id))
        db.commit()
    clients={}
    for name in ids:
        c=TestClient(app);res=c.post("/auth/login",json={"email":f"exit-{name}@example.com","password":password});assert res.status_code==200,res.text;clients[name]=c
    a,b,m,o,x=[clients[n] for n in ("author","reviewer","manager","owner","other")]
    root="/hr-offboarding/cases"
    payload={"employee_id":emps["owner"],"separation_type":"Resignation","notice_date":(date.today()-timedelta(days=30)).isoformat(),"last_day":date.today().isoformat()}
    assert TestClient(app).get(root).status_code==401
    assert o.post(root,json=payload).status_code==403
    assert a.post(root,json={**payload,"last_day":"2000-01-01"}).status_code==422
    result=a.post(root,json=payload);assert result.status_code==201,result.text
    path=root+"/"+str(result.json()["id"])
    report=a.get(path).json()["readiness"]
    assert report["ready"] is False and report["can_complete"] is False
    assert len(report["pending_clearances"])==5 and report["missing_clearances"]==[]
    assert {letter["state"] for letter in report["letters"]}=={"missing"}
    assert report["independent_reviewer"] is False
    assert "readiness" not in o.get(path).json()
    assert "readiness" not in a.get(root).json()[0]
    assert a.post(root,json=payload).status_code==409
    assert x.get(path).status_code==404 and m.get(path).status_code==404
    def send(c,suffix,body):
        view=c.get(path)
        v=view.json()["version"] if view.status_code==200 else a.get(path).json()["version"]
        return c.post(path+suffix,json={**body,"expected_version":v})
    assert send(a,"/decision",{"action":"Submit"}).status_code==409
    before=o.get(path).json()
    assert send(o,"/feedback",{"body":"Synthetic confidential feedback"}).status_code==200
    assert o.get(path).json()==before
    assert send(a,"/feedback",{"body":"HR confidential note"}).status_code==200
    assert o.get(path).json()==before
    assert "feedback" not in o.get(path).json()
    assert "separation_type" not in o.get(path).json()
    clear=a.get(path).json()["clearances"]
    cid=clear[0]["id"];cp="/clearances/"+str(cid)
    assert send(a,cp+"/assign",{"owner_id":ids["manager"]}).status_code==200
    scoped=m.get(path).json();assert len(scoped["clearances"])==1 and "feedback" not in scoped and "last_day" not in scoped and "readiness" not in scoped
    assert send(a,"/feedback",{"body":"Additional HR note"}).status_code==200
    assert m.get(path).json()==scoped
    assert send(m,"/feedback",{"body":"Not authorized"}).status_code==403
    assert send(m,cp+"/confirm",{"status":"Not Applicable","evidence":"Synthetic"}).status_code==403
    assert send(o,cp+"/confirm",{"status":"Confirmed","evidence":"Synthetic"}).status_code==403
    assert send(m,cp+"/confirm",{"status":"Confirmed","evidence":"Synthetic handover"}).status_code==200
    for item in clear[1:]:
        assert send(a,"/clearances/"+str(item["id"])+"/confirm",{"status":"Confirmed","evidence":"Synthetic attestation"}).status_code==200
    assert send(a,"/decision",{"action":"Submit"}).status_code==409
    docs={}
    for title in ("Relieving Letter","Experience Certificate"):
        t=a.post("/hr-documents/templates",json={"name":title,"body":"$employee_name worked with $organization."});assert t.status_code==201,t.text
        d=a.post("/hr-documents",json={"employee_id":emps["owner"],"template_id":t.json()["id"],"organization":"Synthetic Company"});assert d.status_code==201,d.text
        doc=d.json()["id"]
        docs[title]=(doc,t.json()["id"])
        assert send(a,"/documents",{"document_id":doc}).status_code==422
        assert b.post(f"/hr-documents/{doc}/issue",json={"expected_version":1,"reason":"Reviewed"}).status_code==200
        assert send(a,"/documents",{"document_id":doc}).status_code==200
    assert send(a,"/decision",{"action":"Submit"}).status_code==200
    report=a.get(path).json()["readiness"]
    assert report["ready"] and report["pending_clearances"]==[] and not report["can_complete"]
    assert {letter["state"] for letter in report["letters"]}=={"valid"}
    assert b.get(path).json()["readiness"]["can_complete"] is True
    assert send(a,"/decision",{"action":"Complete"}).status_code==403
    revoked,template_id=docs["Relieving Letter"]
    assert b.post(f"/hr-documents/{revoked}/revoke",json={"expected_version":1,"reason":"Synthetic correction"}).status_code==200
    assert a.get(path).json()["ready"] is False
    report=b.get(path).json()["readiness"]
    assert not report["can_complete"] and {letter["title"]:letter["state"] for letter in report["letters"]}=={"Relieving Letter":"invalid","Experience Certificate":"valid"}
    assert send(b,"/decision",{"action":"Complete"}).status_code==409
    assert send(b,"/decision",{"action":"Return"}).status_code==200
    assert send(a,"/documents",{"document_id":revoked}).status_code==422
    wrong=a.post("/hr-documents",json={"employee_id":emps["other"],"template_id":template_id,"organization":"Synthetic Company"})
    assert wrong.status_code==201
    wrong_id=wrong.json()["id"]
    assert b.post(f"/hr-documents/{wrong_id}/issue",json={"expected_version":1,"reason":"Reviewed"}).status_code==200
    assert send(a,"/documents",{"document_id":wrong_id}).status_code==422
    replacement=a.post("/hr-documents",json={"employee_id":emps["owner"],"template_id":template_id,"organization":"Synthetic Company"})
    assert replacement.status_code==201
    replacement_id=replacement.json()["id"]
    assert b.post(f"/hr-documents/{replacement_id}/issue",json={"expected_version":1,"reason":"Reviewed"}).status_code==200
    assert send(a,"/documents",{"document_id":replacement_id}).status_code==200
    assert send(a,"/decision",{"action":"Submit"}).status_code==200
    from models import HROffboardingCase
    with SessionLocal() as db:
        case=db.get(HROffboardingCase,result.json()["id"]);case.last_day=datetime.combine(date.today()+timedelta(days=1),datetime.min.time());db.commit()
    assert b.get(path).json()["readiness"]["last_day_reached"] is False
    assert b.get(path).json()["readiness"]["can_complete"] is False
    assert send(b,"/decision",{"action":"Complete"}).status_code==409
    with SessionLocal() as db:
        case=db.get(HROffboardingCase,result.json()["id"]);case.last_day=datetime.combine(date.today(),datetime.min.time());db.commit()
    assert b.get(path).json()["readiness"]["can_complete"] is True
    assert a.get(path).json()["days_remaining"]==0
    assert "Synthetic confidential feedback" in str(a.get(path).json()["feedback"])
    assert "Synthetic confidential feedback" not in o.get(path).text
    assert "Synthetic confidential feedback" not in m.get(path).text
    with SessionLocal() as db:
        manager=db.get(User,ids["manager"]);manager.role="employee";db.commit()
    downgraded=TestClient(app)
    assert downgraded.post("/auth/login",json={"email":"exit-manager@example.com","password":password}).status_code==200
    assert downgraded.get(path).status_code==404
    assert downgraded.get(root).json()==[]

    def fail(*args):raise RuntimeError("synthetic audit failure")
    event.listen(AuditLog,"before_insert",fail)
    try:
        with pytest.raises(RuntimeError,match="synthetic audit failure"):send(b,"/decision",{"action":"Complete"})
    finally:event.remove(AuditLog,"before_insert",fail)
    assert a.get(path).json()["status"]=="Review"
    assert send(b,"/decision",{"action":"Complete"}).json()["status"]=="Completed"
    assert send(b,"/decision",{"action":"Complete"}).status_code==409
    with SessionLocal() as db:
        assert db.get(Employee,emps["owner"]).is_active
        assert db.query(HROffboardingEvent).filter_by(action="COMPLETE").count()==1

    # Notice date boundaries: joining date inclusive, last day inclusive.
    with SessionLocal() as db:
        joined=db.get(Employee,emps["other"]).date_of_joining.date()
    edge={**payload,"employee_id":emps["other"],"notice_date":joined.isoformat(),"last_day":joined.isoformat()}
    assert a.post(root,json={**edge,"notice_date":(joined-timedelta(days=1)).isoformat()}).status_code==422
    assert a.post(root,json={**edge,"last_day":(joined-timedelta(days=1)).isoformat()}).status_code==422
    edge_result=a.post(root,json=edge)
    assert edge_result.status_code==201,edge_result.text
    assert edge_result.json()["notice_days"]==0
    edge_path=root+"/"+str(edge_result.json()["id"])
    assert a.post(edge_path+"/decision",json={"action":"Cancel","expected_version":1}).status_code==200
    assert a.post(root,json=edge).status_code==201
