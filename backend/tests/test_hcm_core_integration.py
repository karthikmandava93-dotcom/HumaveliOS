"""Cross-module contract and revocable principal acceptance in disposable data."""
import json,os,sys
from pathlib import Path
from datetime import datetime,timezone


def test_hcm_core_integration_v1(tmp_path):
    os.environ["DATABASE_URL"]="sqlite:///"+(tmp_path/"integrations.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL","PEOPLEOS_ADMIN_PASSWORD","PEOPLEOS_MFA_TOTP_SECRET"):os.environ.pop(key,None)
    root=Path(__file__).resolve().parents[2]
    sys.path.insert(0,str(root/"backend"))
    from main import app
    from database import SessionLocal
    from models import User,Employee,UserEmployeeLink,UserSession
    from security import create_user_session,AUTH_COOKIE_NAME
    from fastapi.testclient import TestClient
    contract=json.loads((root/"docs/hcm-core-integration-v1.json").read_text())
    assert contract["schema_version"]=="1.0"
    # FastAPI can retain included routers as nested route objects. Its flattened
    # OpenAPI contract is the version-independent public route inventory.
    implemented={(method.upper(),path) for path,operations in app.openapi()["paths"].items() for method in operations if method.lower() in ("get","post","put","patch","delete","head","options")}
    missing=[(item["method"],item["path"]) for item in contract["integrations"] if (item["method"],item["path"]) not in implemented]
    assert not missing,missing
    assert ("GET",contract["authentication"]["context"]) in implemented
    clients={};users={};people={}
    with SessionLocal() as db:
        for name,role,linked in (("hr","hr",False),("admin","admin",False),("employee","employee",True),("other","employee",True),("unlinked","employee",False)):
            user=User(email=f"contract-{name}@example.invalid",role=role,password_hash="fixture",password_salt="fixture",is_active=True)
            db.add(user);db.flush();users[name]=user.id
            token,_,_=create_user_session(db,user,commit=False)
            clients[name]=TestClient(app);clients[name].cookies.set(AUTH_COOKIE_NAME,token)
            if role=="employee":
                e=Employee(employee_id="CONTRACT-"+name,full_name="Synthetic "+name,email=user.email,department="Engineering",
                           designation="Analyst",employment_type="Full-Time",date_of_joining=datetime.now(timezone.utc).replace(tzinfo=None))
                db.add(e);db.flush();people[name]=e.id
                if linked:db.add(UserEmployeeLink(user_id=user.id,employee_id=e.id))
        db.commit()
    anon=TestClient(app);hr=clients["hr"];admin=clients["admin"];emp=clients["employee"];other=clients["other"];unlinked=clients["unlinked"]
    core="/hcm-core/v1";assets=core+"/assets";benefits=core+"/benefits";context=core+"/context";policy="/compliance/knowledge/v1/search"
    def call(client,entry):
        return client.request(entry["method"],entry["path"],**({"json":{"question":"synthetic workplace conduct"}} if entry["method"]=="POST" else {}))
    for item in contract["integrations"]:
        assert call(anon,item).status_code==401,item
    assert anon.get(context).status_code==401
    for name,client in clients.items():
        result=client.get(context);assert result.status_code==200
        p=result.json()["principal"];assert p["user_id"]==users[name]
        assert p["employee_id"]==(people[name] if name in ("employee","other") else None)
        assert result.json()["authorization"]=="server_evaluated_per_operation" and "no-store" in result.headers["cache-control"]
    assert admin.get(core+"/identity/health").status_code==200
    assert hr.get(core+"/identity/health").status_code==403
    assert hr.get(core+"/organisation/catalogue").status_code==200
    assert admin.get(core+"/organisation/catalogue").status_code==403
    assert admin.get(core+"/organisation/health").status_code==200
    assert hr.get(core+"/onboarding/templates").status_code==200
    assert hr.get("/hr-offboarding/workflow/v1").status_code==200
    for client in (emp,other,unlinked):
        for path in (core+"/identity/health",core+"/organisation/catalogue",core+"/organisation/health",core+"/onboarding/templates","/hr-offboarding/workflow/v1",assets+"/inventory",benefits+"/plans",benefits+"/enrollments"):
            assert client.get(path).status_code==403,path
    assert unlinked.get(assets+"/access").json()["can_read_own"] is False
    assert unlinked.get(benefits+"/access").json()["can_enroll"] is False
    assert unlinked.get(assets+"/mine").status_code==403
    assert unlinked.get(benefits+"/eligible").status_code==403
    assert unlinked.post(policy,json={"question":"synthetic workplace conduct"}).status_code==403
    assert emp.post(policy,json={"question":"synthetic workplace conduct"}).json()["mode"]=="extractive_rules_v1"
    assert emp.get(benefits+"/eligible").status_code==200
    created=hr.post(assets+"/inventory",json={"tag":"SYN-CONTRACT","name":"Synthetic device","category":"Laptop","serial_number":"PRIVATE-SYN"})
    assert created.status_code==201,created.text
    assignment=hr.post(assets+"/inventory/"+str(created.json()["id"])+"/assign",json={"expected_version":1,"employee_id":people["employee"],"confirmed":True})
    assert assignment.status_code==200,assignment.text
    own=emp.get(assets+"/mine");assert own.status_code==200
    assert len(own.json()["items"])==1 and "PRIVATE-SYN" not in own.text
    assert other.get(assets+"/mine").json()["items"]==[]
    # Removing a synthetic explicit link does not infer it back from matching email.
    with SessionLocal() as db:
        db.query(UserEmployeeLink).filter_by(user_id=users["employee"]).delete();db.commit()
    assert emp.get(context).json()["principal"]["employee_id"] is None
    assert emp.get(assets+"/mine").status_code==403
    assert emp.get(benefits+"/mine").status_code==403
    assert emp.post(policy,json={"question":"synthetic workplace conduct"}).status_code==403
    # The same cookie cannot authorize any module after session revocation.
    with SessionLocal() as db:
        for s in db.query(UserSession).filter_by(user_id=users["employee"]):
            s.revoked_at=datetime.now(timezone.utc).replace(tzinfo=None)
        db.commit()
    assert emp.get(context).status_code==401
    for item in contract["integrations"]:
        assert call(emp,item).status_code==401,item
    assert other.get(context).json()["principal"]["employee_id"]==people["other"]
