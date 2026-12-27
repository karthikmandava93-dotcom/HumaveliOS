"""Isolated approvals and tasks lifecycle, scope, dependency and transaction tests."""
import os,sys,base64
from pathlib import Path
from datetime import datetime,timedelta,timezone
import pytest

def test_work_lifecycle(tmp_path):
    os.environ["DATABASE_URL"]="sqlite:///"+(tmp_path/"work.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL","PEOPLEOS_ADMIN_PASSWORD","PEOPLEOS_MFA_TOTP_SECRET"):os.environ.pop(key,None)
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
    from main import app,hash_password
    from database import SessionLocal
    from models import User,Employee,UserEmployeeLink,HRWorkItem,HRWorkEvent,AuditLog
    from fastapi.testclient import TestClient
    from sqlalchemy import event
    password="Synthetic!Work9";salt=b"synthetic-work-01";ids={};emps={}
    with SessionLocal() as db:
        for name,role in (("author","hr"),("reviewer","hr"),("manager","manager"),("owner","employee"),("other","employee"),("admin","admin")):
            u=User(email=f"work-{name}@example.com",role=role,password_hash=hash_password(password,salt),password_salt=base64.urlsafe_b64encode(salt).decode(),is_active=True)
            e=Employee(employee_id=f"WORK-{name}",full_name=f"Synthetic {name}",email=u.email,department="Operations",designation="Analyst",employment_type="Full-Time",date_of_joining=datetime.utcnow())
            db.add_all([u,e]);db.flush();ids[name]=u.id;emps[name]=e.id;db.add(UserEmployeeLink(user_id=u.id,employee_id=e.id))
        db.commit()
    clients={}
    for name in ids:
        c=TestClient(app);res=c.post("/auth/login",json={"email":f"work-{name}@example.com","password":password});assert res.status_code==200,res.text;clients[name]=c
    a,b,m,o,x,admin=[clients[n] for n in ("author","reviewer","manager","owner","other","admin")]
    root="/hr-work"
    assert TestClient(app).get(root+"/items").status_code==401
    assert o.get(root+"/owners").status_code==403
    workflow={"name":"Synthetic approval","approver_ids":[ids["reviewer"],ids["manager"]]}
    assert m.post(root+"/workflows",json=workflow).status_code==403
    assert a.post(root+"/workflows",json={**workflow,"approver_ids":[ids["owner"]]}).status_code==422
    assert a.post(root+"/workflows",json={**workflow,"approver_ids":[ids["reviewer"]]*2}).status_code==422
    w=a.post(root+"/workflows",json=workflow);assert w.status_code==201,w.text
    w2=a.post(root+"/workflows",json=workflow);assert w2.status_code==201 and w2.json()["version"]==2
    due=(datetime.now(timezone.utc)+timedelta(hours=12)).isoformat()
    common={"title":"Synthetic task","description":"Synthetic work","priority":"High","employee_id":emps["owner"],"due_at":due}
    task={**common,"kind":"Task","owner_id":ids["owner"]}
    assert o.post(root+"/items",json=task).status_code==403
    assert a.post(root+"/items",json={**task,"owner_id":ids["other"]}).status_code==403
    assert a.post(root+"/items",json={**task,"due_at":"2020-01-01T00:00:00Z"}).status_code==422
    created=a.post(root+"/items",json=task);assert created.status_code==201,created.text
    tid=created.json()["id"];tp=root+"/items/"+str(tid)
    approval={**common,"title":"Synthetic approval","kind":"Approval","workflow_id":w.json()["id"],"prerequisites":[tid]}
    result=a.post(root+"/items",json=approval);assert result.status_code==201,result.text
    aid=result.json()["id"];ap=root+"/items/"+str(aid)
    assert result.json()["blocked"] is True
    assert a.post(root+"/items",json={**approval,"employee_id":emps["other"]}).status_code==422
    for c in (x,admin):
        assert c.get(ap).status_code==404
        assert c.get(root+"/items").json()==[]
    def decide(c,path,action,v):return c.post(path+"/decision",json={"action":action,"expected_version":v,"reason":"Synthetic decision"})
    assert decide(b,ap,"Approve",1).status_code==403
    assert decide(m,ap,"Approve",1).status_code==404
    assert decide(o,ap,"Approve",1).status_code==403
    assert decide(o,tp,"Complete",1).status_code==403
    assert decide(o,tp,"Start",1).status_code==200
    assert decide(o,tp,"Complete",1).status_code==409
    assert decide(o,tp,"Complete",2).status_code==200
    assert b.get(ap).json()["blocked"] is False
    def fail(*args):raise RuntimeError("synthetic audit failure")
    event.listen(AuditLog,"before_insert",fail)
    try:
        with pytest.raises(RuntimeError,match="synthetic audit failure"):decide(b,ap,"Approve",1)
    finally:event.remove(AuditLog,"before_insert",fail)
    assert b.get(ap).json()["version"]==1
    step=decide(b,ap,"Approve",1);assert step.status_code==200,step.text
    assert step.json()["owner_id"]==ids["manager"] and step.json()["step"]==1
    assert decide(b,ap,"Approve",2).status_code==403
    assert decide(m,ap,"Approve",2).json()["status"]=="Approved"
    assert decide(m,ap,"Reject",3).status_code==409
    assert o.get(ap).json()["events"][-1].get("reason") is None
    assert a.get(root+"/summary").json()["active"]==0
    second=a.post(root+"/items",json={**approval,"prerequisites":[]});assert second.status_code==201
    rp=root+"/items/"+str(second.json()["id"])
    assert decide(b,rp,"Reject",1).json()["status"]=="Rejected"
    third=a.post(root+"/items",json=task);assert third.status_code==201
    with SessionLocal() as db:
        row=db.get(HRWorkItem,third.json()["id"]);row.due_at=datetime.utcnow()-timedelta(hours=1);db.commit()
        assert db.query(HRWorkEvent).filter_by(item_id=aid).count()==3
    assert o.get(root+"/summary").json()["overdue"]==1
    assert x.get(root+"/summary").json()["active"]==0


    # Explicit self-approval prohibition, immutable workflow version, and deadline edges.
    self_w=a.post(root+"/workflows",json={"name":"Self review","approver_ids":[ids["author"]]})
    assert self_w.status_code==201
    assert a.post(root+"/items",json={**approval,"workflow_id":self_w.json()["id"],"prerequisites":[]}).status_code==403
    assert a.post(root+"/items",json={**task,"due_at":"2099-01-01T00:00:00"}).status_code==422
    from hr_work_router import timing
    from types import SimpleNamespace
    fixed=datetime(2026,12,15,12)
    for state in ("Pending","In Progress"):
        for seconds,expected in [(86401,"on_track"),(86400,"due_soon"),(1,"due_soon"),(0,"overdue"),(-1,"overdue")]:
            assert timing(SimpleNamespace(status=state,due_at=fixed+timedelta(seconds=seconds)),now=fixed)==expected
    for state in ("Approved","Rejected","Completed","Cancelled"):
        assert timing(SimpleNamespace(status=state,due_at=fixed-timedelta(seconds=1)),now=fixed)=="inactive"
    # Rejected or cancelled prerequisites never unlock a dependent task.
    rejected_id=second.json()["id"]
    dependent=a.post(root+"/items",json={**task,"prerequisites":[rejected_id]})
    assert dependent.status_code==201 and dependent.json()["blocked"]
    dp=root+"/items/"+str(dependent.json()["id"])
    assert decide(o,dp,"Start",1).status_code==403
    assert decide(a,dp,"Cancel",1).status_code==200
    assert decide(o,dp,"Start",2).status_code==409
    # A reviewer losing their role cannot reject or approve a previously assigned item.
    pending=a.post(root+"/items",json={**approval,"prerequisites":[]})
    assert pending.status_code==201
    pp=root+"/items/"+str(pending.json()["id"])
    with SessionLocal() as db:
        reviewer=db.get(User,ids["reviewer"]);reviewer.role="employee";db.commit()
    downgraded=TestClient(app)
    assert downgraded.post("/auth/login",json={"email":"work-reviewer@example.com","password":password}).status_code==200
    assert not set(downgraded.get(pp).json()["actions"]) & {"Approve","Reject"}
    assert decide(downgraded,pp,"Reject",1).status_code==403
    assert decide(downgraded,pp,"Approve",1).status_code==403
    assert a.get(pp).json()["version"]==1


    # V24: attention and search work against the complete authorized queue.
    active_blocked=a.post(root+"/items",json={**task,"title":"Synthetic waiting task","prerequisites":[rejected_id]})
    assert active_blocked.status_code==201,active_blocked.text
    blocked_id=active_blocked.json()["id"]
    all_rows=a.get(root+"/items?limit=100").json()
    def matches(row,attention):
        if attention=="inactive":return row["timing"]=="inactive"
        if row["timing"]=="inactive":return False
        if attention=="active":return True
        if attention=="blocked":return row["blocked"]
        if attention=="clear":return not row["blocked"]
        return row["timing"]==attention
    for attention in ("active","overdue","due_soon","on_track","blocked","clear","inactive"):
        expected=[r["id"] for r in all_rows if matches(r,attention)]
        assert [r["id"] for r in a.get(root+"/items",params={"attention":attention}).json()]==expected
        assert [r["id"] for r in o.get(root+"/items",params={"attention":attention}).json()]==expected
        for c in (x,admin):
            assert c.get(root+"/items",params={"attention":attention}).json()==[]
    assert a.get(root+"/items?attention=blocked&status=Cancelled").json()==[]
    assert a.get(root+"/items?attention=blocked&mine=true").json()==[]
    assert [r["id"] for r in o.get(root+"/items?attention=blocked&mine=true&kind=Task&priority=High&search=waiting").json()]==[blocked_id]
    assert o.get(root+"/items?search=%25").json()==[]
    assert o.get(root+"/items?attention=invalid").status_code==422
    assert o.get(root+"/items?priority=invalid").status_code==422
    assert TestClient(app).get(root+"/items?attention=blocked").status_code==401
    with SessionLocal() as db:
        for n in range(55):
            db.add(HRWorkItem(title="Synthetic queue filler",description="Test only",kind="Task",priority="Medium",
                employee_id=emps["other"],owner_id=ids["other"],created_by=ids["author"],
                due_at=datetime.utcnow()-timedelta(days=2),status="Pending"))
        db.commit()
    assert blocked_id not in [r["id"] for r in a.get(root+"/items").json()]
    assert [r["id"] for r in a.get(root+"/items?attention=blocked").json()]==[blocked_id]
    assert x.get(root+"/items?attention=blocked").json()==[]
    assert len(x.get(root+"/items?attention=overdue&limit=100").json())==55
    ordered=a.get(root+"/items?attention=overdue&limit=100").json()
    assert len(ordered)==56
    assert [r["id"] for r in a.get(root+"/items?attention=overdue&limit=2&offset=50").json()]==[r["id"] for r in ordered[50:52]]
