"""Organisation catalogue and read-only coverage, synthetic isolated database."""
import os,sys
from pathlib import Path
from datetime import datetime, timezone


def test_org_catalogue_health_and_rbac(tmp_path):
    os.environ["DATABASE_URL"]="sqlite:///"+(tmp_path/"org.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL","PEOPLEOS_ADMIN_PASSWORD","PEOPLEOS_MFA_TOTP_SECRET"):
        os.environ.pop(key,None)
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
    from main import app
    from database import SessionLocal
    from models import User,Employee,UserEmployeeLink,AttendanceReportingLink,OrganisationCatalogEvent,OrganisationCatalogEntry
    from security import create_user_session,AUTH_COOKIE_NAME
    from fastapi.testclient import TestClient
    from hcm_org_router import cycle_members
    clients={}; ids={}; employees={}
    with SessionLocal() as db:
        for name,role in (("hr","hr"),("admin","admin"),("a","manager"),("b","manager"),("staff","employee")):
            u=User(email=name+"-fixture@example.invalid",role=role,password_hash="fixture",password_salt="fixture")
            db.add(u);db.flush();ids[name]=u.id
            raw,_,_=create_user_session(db,u,commit=False)
            clients[name]=TestClient(app);clients[name].cookies.set(AUTH_COOKIE_NAME,raw)
            if role in ("manager","employee"):
                e=Employee(employee_id=name,full_name="PRIVATE "+name,email=u.email,department=" Engineering " if name!="staff" else "Unmapped",
                           designation="Engineer",employment_type="Full-Time",location=None,date_of_joining=datetime.now(timezone.utc).replace(tzinfo=None))
                db.add(e);db.flush();employees[name]=e.id;db.add(UserEmployeeLink(user_id=u.id,employee_id=e.id))
        db.add_all([AttendanceReportingLink(employee_id=employees["a"],manager_user_id=ids["b"]),
                    AttendanceReportingLink(employee_id=employees["b"],manager_user_id=ids["a"])])
        db.commit()
    assert cycle_members({1:2,2:1,3:1,4:5,5:6})=={1,2}
    path="/hcm-core/v1/organisation"
    payload={"kind":"department","code":"ENG","name":"Engineering"}
    anon=TestClient(app)
    assert anon.get(path+"/health").status_code==401
    assert clients["staff"].get(path+"/health").status_code==403
    assert clients["admin"].post(path+"/catalogue",json=payload).status_code==403
    assert clients["admin"].get(path+"/catalogue").status_code==403
    hr=clients["hr"];made=hr.post(path+"/catalogue",json=payload)
    assert made.status_code==201,made.text
    row=made.json();assert row["version"]==1
    assert hr.post(path+"/catalogue",json={**payload,"code":"ENG2","name":" engineering "}).status_code==409
    assert hr.post(path+"/catalogue",json={**payload,"name":"Other"}).status_code==409
    assert hr.get(path+"/catalogue").json()["items"]==[row]
    response=clients["admin"].get(path+"/health");assert response.status_code==200,response.text
    health=response.json();assert response.headers["cache-control"]=="no-store"
    assert health["active_employees"]==3
    assert health["catalogue_coverage"][0]=={"kind":"department","configured_active":1,"recorded_matched":2,"missing":0,"recorded_unmatched":1}
    assert health["reporting"]=={"coverage":"complete","valid_links":2,"invalid_links":0,"cycle_members":2,"no_explicit_link":1}
    assert "PRIVATE" not in response.text and "Engineering" not in response.text
    update={"expected_version":1,"name":"Engineering","is_active":False}
    changed=hr.patch(path+"/catalogue/"+str(row["id"]),json=update)
    assert changed.status_code==200,changed.text
    assert changed.json()["version"]==2
    assert hr.patch(path+"/catalogue/"+str(row["id"]),json=update).status_code==409
    assert hr.get(path+"/health").json()["catalogue_coverage"][0]["recorded_unmatched"]==3
    with SessionLocal() as db:
        assert db.query(OrganisationCatalogEntry).count()==1
        assert db.query(OrganisationCatalogEvent).count()==2
        assert db.get(Employee,employees["a"]).department==" Engineering "
