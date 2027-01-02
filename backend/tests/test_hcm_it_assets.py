"""Synthetic asset inventory, custody and own-view authorization."""
import os,sys
from pathlib import Path
from datetime import datetime,timezone,timedelta


def test_asset_lifecycle(tmp_path):
    os.environ["DATABASE_URL"]="sqlite:///"+(tmp_path/"assets.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL","PEOPLEOS_ADMIN_PASSWORD","PEOPLEOS_MFA_TOTP_SECRET"):os.environ.pop(key,None)
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
    from main import app
    from database import SessionLocal
    from models import User,Employee,UserEmployeeLink,ITAsset,ITAssetCustody,ITAssetEvent
    from security import create_user_session,AUTH_COOKIE_NAME
    from fastapi.testclient import TestClient
    clients={};ids={};emps={}
    with SessionLocal() as db:
        for name,role in (("hr","hr"),("employee","employee"),("other","employee"),("manager","manager"),("admin","admin"),("unlinked","employee")):
            u=User(email=f"asset-{name}@example.invalid",role=role,password_hash="fixture",password_salt="fixture",is_active=True)
            db.add(u);db.flush();ids[name]=u.id
            token,_,_=create_user_session(db,u,commit=False)
            clients[name]=TestClient(app);clients[name].cookies.set(AUTH_COOKIE_NAME,token)
            if role!="hr":
                e=Employee(employee_id="A-"+name,full_name="Synthetic "+name,email=u.email,department="Operations",
                           designation="Analyst",employment_type="Full-Time",date_of_joining=datetime.utcnow())
                db.add(e);db.flush();emps[name]=e.id
                if name!="unlinked":db.add(UserEmployeeLink(user_id=u.id,employee_id=e.id))
        db.commit()
    hr=clients["hr"];emp=clients["employee"];other=clients["other"];manager=clients["manager"]
    base="/hcm-core/v1/assets";inventory=base+"/inventory";mine=base+"/mine"
    assert TestClient(app).get(inventory).status_code==401
    assert hr.get(base+"/access").json()=={"schema_version":"1.0","can_manage":True,"can_read_own":False}
    assert emp.get(base+"/access").json()["can_read_own"] is True
    for c in (emp,other,manager,clients["admin"],clients["unlinked"]):
        assert c.get(inventory).status_code==403
        assert c.post(inventory,json={"tag":"TEST","name":"Synthetic","category":"Laptop"}).status_code==403
    assert clients["unlinked"].get(mine).status_code==403
    assert emp.get(mine).json()["items"]==[]
    payload={"tag":"LAPTOP-001","name":"Synthetic Device","category":"Laptop","serial_number":"SYN-PRIVATE-1"}
    r=hr.post(inventory,json=payload);assert r.status_code==201,r.text
    asset=r.json();aid=asset["id"];path=inventory+"/"+str(aid)
    assert asset["status"]=="Available" and asset["version"]==1 and asset["integrity_ok"]
    assert hr.post(inventory,json=payload).status_code==409
    r=hr.patch(path,json={"expected_version":1,"name":"Synthetic Laptop","category":"Laptop","serial_number":"SYN-PRIVATE-1"})
    assert r.status_code==200,r.text;assert r.json()["version"]==2
    assert hr.patch(path,json={"expected_version":1,"name":"Stale","category":"Laptop"}).status_code==409
    assert hr.get(base+"/eligible?query=A-employee").json()["items"][0]["id"]==emps["employee"]
    assert hr.get(base+"/eligible?query=A-unlinked").json()["items"]==[]
    future=(datetime.now(timezone.utc).date()+timedelta(days=5)).isoformat()
    issue={"expected_version":2,"employee_id":emps["employee"],"expected_return_date":future,"confirmed":True}
    assert hr.post(path+"/assign",json={**issue,"employee_id":emps["unlinked"]}).status_code==409
    assert hr.post(path+"/assign",json={**issue,"expected_return_date":"2000-01-01"}).status_code==422
    assert hr.post(path+"/assign",json={**issue,"confirmed":False}).status_code==422
    r=hr.post(path+"/assign",json=issue);assert r.status_code==200,r.text
    assigned=r.json();cid=assigned["custody"]["id"];assert assigned["status"]=="Assigned" and assigned["version"]==3
    assert hr.get(inventory+"?employee_id="+str(emps["employee"])).json()["items"][0]["id"]==aid
    assert hr.post(path+"/assign",json=issue).status_code==409
    assert hr.post(path+"/state",json={"expected_version":3,"status":"Retired"}).status_code==409
    assert hr.patch(path,json={"expected_version":3,"name":"No edit","category":"Laptop"}).status_code==409
    own=emp.get(mine).json()["items"][0];assert own["id"]==cid and own["asset_version"]==3
    assert "serial_number" not in own and "SYN-PRIVATE-1" not in emp.get(mine).text
    assert other.get(mine).json()["items"]==[] and manager.get(mine).json()["items"]==[]
    ack=base+"/assignments/"+str(cid)+"/acknowledge"
    assert other.post(ack,json={"expected_version":3,"confirmed":True}).status_code==404
    assert manager.post(ack,json={"expected_version":3,"confirmed":True}).status_code==404
    r=emp.post(ack,json={"expected_version":3,"confirmed":True});assert r.status_code==200,r.text
    assert r.json()["asset_version"]==4
    assert emp.post(ack,json={"expected_version":4,"confirmed":True}).status_code==409
    assert hr.post(path+"/return",json={"expected_version":3,"custody_id":cid,"condition":"Damaged","confirmed":True}).status_code==409
    r=hr.post(path+"/return",json={"expected_version":4,"custody_id":cid,"condition":"Damaged","confirmed":True})
    assert r.status_code==200,r.text;assert r.json()["status"]=="Maintenance" and r.json()["version"]==5
    assert hr.post(path+"/assign",json={**issue,"expected_version":5}).status_code==409
    assert hr.post(path+"/state",json={"expected_version":5,"status":"Available"}).status_code==200
    r=hr.post(path+"/assign",json={**issue,"expected_version":6,"employee_id":emps["other"]});assert r.status_code==200,r.text
    new=r.json();assert new["version"]==7 and new["custody"]["id"]!=cid
    historical=emp.get(mine).json()["items"][0];assert historical["asset_version"] is None and historical["returned_condition"]=="Damaged"
    assert "employee_id" not in historical and "status" not in historical
    assert other.get(mine).json()["items"][0]["asset_version"]==7
    assert hr.post(path+"/return",json={"expected_version":7,"custody_id":cid,"condition":"Good","confirmed":True}).status_code==409
    assert hr.post(path+"/return",json={"expected_version":7,"custody_id":new["custody"]["id"],"condition":"Good","confirmed":True}).status_code==200
    assert hr.post(path+"/state",json={"expected_version":8,"status":"Retired"}).status_code==200
    assert hr.post(path+"/state",json={"expected_version":9,"status":"Available"}).status_code==409
    events=hr.get(path+"/events").json()["items"]
    assert [e["version"] for e in events]==list(range(9,0,-1))
    assert emp.get(path+"/events").status_code==403
    with SessionLocal() as db:
        assert db.query(ITAsset).count()==1
        assert db.query(ITAssetCustody).filter_by(active_slot=1).count()==0
        assert db.query(ITAssetEvent).count()==9
        assert db.get(Employee,emps["employee"]).is_active and db.get(User,ids["employee"]).is_active
