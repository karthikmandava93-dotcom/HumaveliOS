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
    assert a.post(root,json=payload).status_code==409
    assert x.get(path).status_code==404 and m.get(path).status_code==404
    def send(c,suffix,body):
        v=a.get(path).json()["version"]
        return c.post(path+suffix,json={**body,"expected_version":v})
    assert send(a,"/decision",{"action":"Submit"}).status_code==409
    assert send(o,"/feedback",{"body":"Synthetic confidential feedback"}).status_code==200
    assert "feedback" not in o.get(path).json()
    assert "separation_type" not in o.get(path).json()
    clear=a.get(path).json()["clearances"]
    cid=clear[0]["id"];cp="/clearances/"+str(cid)
    assert send(a,cp+"/assign",{"owner_id":ids["manager"]}).status_code==200
    scoped=m.get(path).json();assert len(scoped["clearances"])==1 and "feedback" not in scoped and "last_day" not in scoped
    assert send(m,"/feedback",{"body":"Not authorized"}).status_code==403
    assert send(m,cp+"/confirm",{"status":"Not Applicable","evidence":"Synthetic"}).status_code==403
    assert send(o,cp+"/confirm",{"status":"Confirmed","evidence":"Synthetic"}).status_code==403
    assert send(m,cp+"/confirm",{"status":"Confirmed","evidence":"Synthetic handover"}).status_code==200
    for item in clear[1:]:
        assert send(a,"/clearances/"+str(item["id"])+"/confirm",{"status":"Confirmed","evidence":"Synthetic attestation"}).status_code==200
    assert send(a,"/decision",{"action":"Submit"}).status_code==409
    for title in ("Relieving Letter","Experience Certificate"):
        t=a.post("/hr-documents/templates",json={"name":title,"body":"$employee_name worked with $organization."});assert t.status_code==201,t.text
        d=a.post("/hr-documents",json={"employee_id":emps["owner"],"template_id":t.json()["id"],"organization":"Synthetic Company"});assert d.status_code==201,d.text
        doc=d.json()["id"]
        assert send(a,"/documents",{"document_id":doc}).status_code==422
        assert b.post(f"/hr-documents/{doc}/issue",json={"expected_version":1,"reason":"Reviewed"}).status_code==200
        assert send(a,"/documents",{"document_id":doc}).status_code==200
    assert send(a,"/decision",{"action":"Submit"}).status_code==200
    assert send(a,"/decision",{"action":"Complete"}).status_code==403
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
