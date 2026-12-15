"""Read-only intelligence regression with deterministic recorded event samples."""
import os,sys
from pathlib import Path
from datetime import datetime,timedelta
from types import SimpleNamespace

def test_operations_intelligence(tmp_path):
    os.environ["DATABASE_URL"]="sqlite:///"+(tmp_path/"intel.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL","PEOPLEOS_ADMIN_PASSWORD","PEOPLEOS_MFA_TOTP_SECRET"):os.environ.pop(key,None)
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
    from main import app,hash_password
    from database import SessionLocal
    from models import User,Employee,UserEmployeeLink,HROperationRequest,HROperationEvent,HRWorkItem,HRWorkEvent,HRWorkDependency,HROffboardingCase,HROffboardingClearance
    from hr_operations_intelligence import build
    from fastapi.testclient import TestClient
    import base64
    now=datetime(2026,12,15,12); ids={};emps={};salt=b"synthetic-intel";password="Synthetic!Intel9"
    with SessionLocal() as db:
        for name,role in (("hr","hr"),("owner","employee"),("other","employee"),("manager","manager"),("admin","admin")):
            u=User(email=name+"-intel@example.com",role=role,password_hash=hash_password(password,salt),password_salt=base64.urlsafe_b64encode(salt).decode(),is_active=True)
            e=Employee(employee_id="INTEL-"+name,full_name="Synthetic "+name,email=u.email,department="Finance" if name=="owner" else "Operations",designation="Analyst",employment_type="Full-Time",date_of_joining=now-timedelta(days=365))
            db.add_all([u,e]);db.flush();ids[name]=u.id;emps[name]=e.id;db.add(UserEmployeeLink(user_id=u.id,employee_id=e.id))
        db.flush()
        for n,hours,status in [(1,24,"Resolved"),(2,25,"Resolved"),(3,48,"Submitted")]:
            h=HROperationRequest(employee_id=emps["owner"],created_by=ids["owner"],category="General",title="Synthetic",description="PRIVATE_TEXT",priority="High",status=status,created_at=now-timedelta(days=3))
            db.add(h);db.flush()
            if status=="Resolved":
                db.add(HROperationEvent(request_id=h.id,actor_id=ids["hr"],version=2,action="TRANSITION",previous_status="In Progress",status="Resolved",created_at=h.created_at+timedelta(hours=hours)))
        a=HRWorkItem(title="Synthetic approval",description="PRIVATE_TEXT",kind="Approval",priority="High",employee_id=emps["owner"],owner_id=ids["hr"],created_by=ids["hr"],status="Approved",version=3,created_at=now-timedelta(days=2),due_at=now)
        db.add(a);db.flush()
        for v,h in [(2,5),(3,10)]:db.add(HRWorkEvent(item_id=a.id,actor_id=ids["hr"],version=v,action="APPROVE",created_at=a.created_at+timedelta(hours=h)))
        pre=HRWorkItem(title="Synthetic prerequisite",description="PRIVATE_TEXT",kind="Task",priority="Medium",employee_id=emps["owner"],owner_id=ids["owner"],created_by=ids["hr"],status="Rejected",created_at=now-timedelta(days=1),due_at=now)
        dep=HRWorkItem(title="Synthetic blocked",description="PRIVATE_TEXT",kind="Task",priority="High",employee_id=emps["owner"],owner_id=ids["owner"],created_by=ids["hr"],status="Pending",created_at=now-timedelta(days=1),due_at=now)
        db.add_all([pre,dep]);db.flush();db.add(HRWorkDependency(item_id=dep.id,prerequisite_id=pre.id))
        o=HROffboardingCase(employee_id=emps["owner"],separation_type="Resignation",notice_date=now-timedelta(days=30),last_day=now,created_by=ids["hr"])
        db.add(o);db.flush();db.add(HROffboardingClearance(case_id=o.id,category="Asset return",department="Administration",owner_id=ids["manager"],status="Pending",evidence="PRIVATE_TEXT"))
        db.commit()
        def result(name,role,days=30):return build(db,SimpleNamespace(role=role,user_id=ids[name]),emps[name],now,days)
        data=result("hr","hr")
        assert data["helpdesk"]["sla_percent"]==50 and data["helpdesk"]["resolution"]=={"mean_hours":24.5,"samples":2}
        assert data["helpdesk"]["overdue"]==1 and data["work"]["blocked"]==1 and data["work"]["overdue"]==1
        assert data["work"]["approval_turnaround"]=={"mean_hours":10.0,"samples":1}
        assert data["offboarding"]["last_day_reached_not_ready"]==1
        assert data["departments"]==[{"department":"Finance","helpdesk":1,"work":1,"offboarding":1}]
        assert len(data["recommendations"])==5 and "PRIVATE_TEXT" not in str(data)
        own=result("owner","employee");assert own["helpdesk"]["total"]==3 and own["offboarding"]["active"]==1
        assert own["departments"]==[] and own["owners"]==[] and own["documents"]["drafts"] is None
        for name,role in (("other","employee"),("manager","manager"),("admin","admin")):
            scoped=result(name,role);assert scoped["helpdesk"]["total"]==0 and scoped["offboarding"]["active"]==0 and scoped["work"]["total"]==0
            assert scoped["helpdesk"]["sla_percent"] is None and scoped["work"]["approval_turnaround"]["samples"]==0
            assert scoped["recommendations"]==[]
        # Period edges: exact start and now included, earlier and future excluded.
        for delta in (-1,0,1,7*86400,7*86400+1):
            at=now-timedelta(days=7)+timedelta(seconds=delta)
            h=HROperationRequest(employee_id=emps["owner"],created_by=ids["owner"],category="General",title="Boundary",description="PRIVATE_TEXT",priority="High",status="Resolved",created_at=at-timedelta(hours=1))
            db.add(h);db.flush()
            db.add(HROperationEvent(request_id=h.id,actor_id=ids["hr"],version=2,action="TRANSITION",previous_status="In Progress",status="Resolved",created_at=at))
        db.commit()
        assert result("hr","hr",7)["helpdesk"]["first_resolutions"]==5
        assert result("hr","hr",30)["helpdesk"]["first_resolutions"]==6
        # Terminal item missing its final event must not use intermediate approval.
        a.version=4;db.commit()
        assert result("hr","hr")["work"]["approval_turnaround"]=={"mean_hours":None,"samples":0}
        a.version=3;db.commit()
        assert result("hr","hr")["owners"]==[{"owner_id":ids["owner"],"open_items":1}]
        # Confirm readiness uses valid linked document versions and excludes revoked documents.
        from models import HRDocument,HRDocumentTemplate,HROffboardingDocument
        from hr_offboarding_router import CHECKLIST
        for category,department in CHECKLIST.items():
            c=db.query(HROffboardingClearance).filter_by(case_id=o.id,category=category).first()
            if not c:
                c=HROffboardingClearance(case_id=o.id,category=category,department=department)
                db.add(c)
            c.status="Confirmed"
        for title in ("Relieving Letter","Experience Certificate"):
            t=HRDocumentTemplate(name=title,version=1,body="PRIVATE_TEXT",created_by=ids["hr"])
            db.add(t);db.flush()
            d=HRDocument(employee_id=emps["owner"],template_id=t.id,title=title,status="Issued",version=1,created_by=ids["hr"])
            db.add(d);db.flush();db.add(HROffboardingDocument(case_id=o.id,document_id=d.id,document_version=1))
        db.commit()
        assert result("hr","hr")["offboarding"]["ready"]==1
        assert result("owner","employee")["documents"]["issued"]==2
        d.status="Revoked";db.commit()
        assert result("hr","hr")["offboarding"]["ready"]==0
        assert result("owner","employee")["documents"]["issued"]==1
        assert result("owner","employee")["documents"]["revoked"] is None
    client=TestClient(app)
    assert client.get("/hr-operations-intelligence").status_code==401
    res=client.post("/auth/login",json={"email":"owner-intel@example.com","password":password});assert res.status_code==200,res.text
    res=client.get("/hr-operations-intelligence?days=30")
    assert res.status_code==200,res.text
    assert "no-store" in {v.strip().lower() for v in res.headers["cache-control"].split(",")}
    assert res.json()["scope"]=="authorized_records"
    assert client.get("/hr-operations-intelligence?days=6").status_code==422
