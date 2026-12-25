"""Isolated synthetic HR Operations lifecycle and authorization regression."""
import os
import sys
from datetime import datetime
from pathlib import Path

def test_operations_scope_lifecycle_and_atomic_audit(tmp_path):
    os.environ["DATABASE_URL"] = "sqlite:///" + (tmp_path / "operations.db").as_posix()
    os.environ.pop("PEOPLEOS_ADMIN_EMAIL", None)
    os.environ.pop("PEOPLEOS_ADMIN_PASSWORD", None)
    os.environ.pop("PEOPLEOS_MFA_TOTP_SECRET", None)
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from main import app, hash_password
    from database import SessionLocal
    from models import User, Employee, UserEmployeeLink, HROperationEvent, HROperationRequest, AuditLog
    from fastapi.testclient import TestClient
    from sqlalchemy import event
    import base64
    password = "Synthetic!Operations9"
    salt = b"synthetic-ops-01"
    ids, emps = {}, {}
    with SessionLocal() as db:
        for role in ("hr", "admin", "manager", "employee", "other"):
            user = User(email=f"ops-{role}@example.com", role="employee" if role=="other" else role,
                        password_hash=hash_password(password,salt), password_salt=base64.urlsafe_b64encode(salt).decode(),is_active=True)
            emp = Employee(employee_id=f"SYN-{role}", full_name=f"Synthetic {role}",email=user.email,
                           department="Operations",designation="Analyst",employment_type="Full-Time",date_of_joining=datetime.utcnow())
            db.add_all([user,emp]); db.flush()
            ids[role],emps[role]=user.id,emp.id
            db.add(UserEmployeeLink(user_id=user.id,employee_id=emp.id))
        db.commit()
    clients={}
    for role in ids:
        c=TestClient(app)
        response=c.post("/auth/login",json={"email":f"ops-{role}@example.com","password":password})
        assert response.status_code==200,response.text
        clients[role]=c
    hr,emp,other,admin,manager=[clients[x] for x in ("hr","employee","other","admin","manager")]
    base="/hr-operations"
    payload={"category":"Documentation","title":"Synthetic certificate","description":"Test only","priority":"Medium"}
    assert TestClient(app).get(base+"/requests").status_code==401
    assert emp.post(base+"/requests",json={**payload,"employee_id":emps["other"]}).status_code==403
    assert emp.post(base+"/requests",json={**payload,"status":"Resolved"}).status_code==422
    created=emp.post(base+"/requests",json=payload)
    assert created.status_code==201,created.text
    rid=created.json()["id"]; path=base+"/requests/"+str(rid)
    assert emp.get(path).json()["version"]==1
    assert len(emp.get(base+"/requests").json())==1
    for c in (other,admin,manager):
        assert c.get(path).status_code==404
        assert c.get(base+"/requests").json()==[]
    assert admin.get(base+"/summary").json()=={"total":1,"by_status":{"Submitted":1},"scope":"aggregate"}
    assert other.get(base+"/summary").json()["total"]==0
    assert manager.patch(path,json={"status":"Assigned","expected_version":1,"assigned_to":ids["hr"]}).status_code==403
    assert hr.patch(path,json={"status":"Resolved","expected_version":1}).status_code==409
    assert hr.patch(path,json={"status":"Assigned","expected_version":1,"assigned_to":ids["employee"]}).status_code==400
    assert hr.patch(path,json={"status":"Assigned","expected_version":1,"assigned_to":ids["hr"]}).status_code==200
    assert hr.patch(path,json={"status":"In Progress","expected_version":1}).status_code==409
    # Simulated audit failure must roll back the corresponding request and event.
    def fail_audit(*args):
        raise RuntimeError("synthetic audit failure")
    event.listen(AuditLog,"before_insert",fail_audit)
    try:
        import pytest
        with pytest.raises(RuntimeError,match="synthetic audit failure"):
            hr.patch(path,json={"status":"In Progress","expected_version":2})
    finally:
        event.remove(AuditLog,"before_insert",fail_audit)
    assert hr.get(path).json()["version"]==2
    with SessionLocal() as db:
        assert db.query(HROperationEvent).filter_by(request_id=rid).count()==2
    for version,status in [(2,"In Progress"),(3,"Resolved"),(4,"Closed")]:
        assert hr.patch(path,json={"status":status,"expected_version":version}).status_code==200
    assert hr.get(path).json()["status"]=="Closed"
    assert hr.patch(path,json={"status":"In Progress","expected_version":5}).status_code==409
    with SessionLocal() as db:
        assert db.query(HROperationRequest).count()==1
        assert db.query(HROperationEvent).filter_by(request_id=rid).count()==5
        assert db.query(AuditLog).filter_by(module="HR Operations",target_id=str(rid)).count()==5

    # V10.3 confidentiality and SLA regression with an independent request.
    from models import HRRequestComment
    from datetime import timedelta
    assert emp.get(base+"/assignees").status_code==403
    assert hr.get(base+"/assignees").json()==[{"id":ids["hr"],"email":"ops-hr@example.com"}]
    second=emp.post(base+"/requests",json={**payload,"title":"Urgent synthetic case","priority":"High"})
    assert second.status_code==201,second.text
    second_id=second.json()["id"]
    url=base+"/requests/"+str(second_id)
    assert second.json()["sla"]["escalation_required"] is True
    assert emp.post(url+"/comments",json={"body":"Forbidden","visibility":"internal","expected_version":1}).status_code==403
    assert other.get(url+"/comments").status_code==404
    assert other.post(url+"/comments",json={"body":"Forbidden","expected_version":1}).status_code==404
    visible_before=emp.get(url).json()
    assert hr.post(url+"/comments",json={"body":"Private synthetic note","visibility":"internal","expected_version":1}).status_code==201
    assert emp.get(url+"/comments").json()==[]
    assert all(e["action"]!="INTERNAL_COMMENT" for e in emp.get(url).json()["events"])
    assert hr.get(url+"/comments").json()[0]["body"]=="Private synthetic note"
    visible_after=emp.get(url).json()
    assert visible_after["version"]==visible_before["version"]==1
    assert visible_after["updated_at"]==visible_before["updated_at"]
    assert visible_after["events"]==visible_before["events"]
    assert emp.get(base+"/requests").json()[0]["version"]==1
    assert emp.post(url+"/comments",json={"body":"Public synthetic reply","expected_version":1}).status_code==201
    assert emp.post(url+"/comments",json={"body":"Stale","expected_version":1}).status_code==409
    assert emp.get(url).json()["version"]==2
    assert [e["version"] for e in emp.get(url).json()["events"]]==[1,2]
    assert [c["body"] for c in emp.get(url+"/comments").json()]==["Public synthetic reply"]
    assert len(hr.get(url+"/comments").json())==2
    assert other.get(base+"/requests?search=Urgent").json()==[]
    assert [r["id"] for r in hr.get(base+"/requests?search=Urgent&priority=High&status=Submitted").json()]==[second_id]
    assert hr.get(base+"/requests?search=%25").json()==[]
    with SessionLocal() as db:
        row=db.get(HROperationRequest,second_id)
        row.created_at=datetime.utcnow()-timedelta(hours=25)
        db.commit()
    assert hr.get(url).json()["sla"]["state"]=="breached"
    assert hr.get(base+"/intelligence").json()["counts"]["breached"]==1
    assert other.get(base+"/intelligence").json()["counts"]["active"]==0
    event.listen(AuditLog,"before_insert",fail_audit)
    try:
        with pytest.raises(RuntimeError,match="synthetic audit failure"):
            hr.post(url+"/comments",json={"body":"Rollback","expected_version":3})
    finally:
        event.remove(AuditLog,"before_insert",fail_audit)
    assert hr.get(url).json()["version"]==3
    with SessionLocal() as db:
        assert db.query(HRRequestComment).filter_by(request_id=second_id).count()==2
        assert db.query(HROperationEvent).filter_by(request_id=second_id).count()==3


    # Fixed-clock unit boundaries for all priorities, independent of wall-clock drift.
    from hr_operations_router import sla
    from types import SimpleNamespace
    fixed=datetime(2026,12,15,12,0,0)
    for priority,hours in {"High":24,"Medium":72,"Low":120}.items():
        for remaining,expected in [(12*3600+1,"on_track"),(12*3600,"due_soon"),(1,"due_soon"),(0,"breached"),(-1,"breached")]:
            sample=SimpleNamespace(priority=priority,status="Assigned",created_at=fixed-timedelta(hours=hours)+timedelta(seconds=remaining))
            result=sla(sample,now=fixed)
            assert result["state"]==expected,(priority,remaining,result)
            assert result["escalation_required"]==(expected=="breached")
            assert result["due_at"]==(fixed+timedelta(seconds=remaining)).isoformat()+"Z"
        for status in ("Resolved","Closed","Cancelled"):
            sample=SimpleNamespace(priority=priority,status=status,created_at=fixed-timedelta(hours=hours+1))
            result=sla(sample,now=fixed)
            assert result["state"]=="inactive"
            assert result["hours_remaining"] is None
            assert result["escalation_required"] is False
        sample=SimpleNamespace(priority=priority,status="Submitted",created_at=fixed)
        assert sla(sample,now=fixed)["escalation_required"]==(priority=="High")
    # Verify SQL summary agrees with per-request SLA states using stable margins.
    with SessionLocal() as db:
        for priority,hours in {"High":24,"Medium":72,"Low":120}.items():
            for remaining,status in [(13,"Assigned"),(11,"Assigned"),(-1,"Assigned"),(-1,"Resolved"),(-1,"Closed"),(-1,"Cancelled")]:
                db.add(HROperationRequest(employee_id=emps["employee"],created_by=ids["employee"],assigned_to=ids["hr"],category="General",title="Synthetic SLA boundary",description="Test only",priority=priority,status=status,created_at=datetime.utcnow()-timedelta(hours=hours-remaining)))
        db.commit()
    rows=hr.get(base+"/requests?limit=100").json()
    counts=hr.get(base+"/intelligence").json()["counts"]
    assert counts["breached"]==sum(r["sla"]["state"]=="breached" for r in rows)==4
    assert counts["due_soon"]==sum(r["sla"]["state"]=="due_soon" for r in rows)==3
    assert counts["escalations"]==sum(r["sla"]["escalation_required"] for r in rows)==4


    # V23: SLA triage matches existing policy, before pagination and without wider access.
    def expected_attention(row, attention):
        state = row["sla"]["state"]
        if attention == "active":
            return state != "inactive"
        if attention == "unassigned":
            return state != "inactive" and row["assigned_to"] is None
        if attention == "escalation":
            return row["sla"]["escalation_required"]
        return state == attention

    for attention in ("active", "breached", "due_soon", "on_track", "escalation", "unassigned", "inactive"):
        expected = [r["id"] for r in rows if expected_attention(r, attention)]
        assert [r["id"] for r in hr.get(base+"/requests", params={"attention":attention}).json()] == expected
        assert [r["id"] for r in emp.get(base+"/requests", params={"attention":attention}).json()] == expected
        for c in (other,admin,manager):
            assert c.get(base+"/requests", params={"attention":attention}).json() == []
    assert hr.get(base+"/requests?attention=invalid").status_code == 422
    assert hr.get(base+"/requests?sort=invalid").status_code == 422
    assert TestClient(app).get(base+"/requests?attention=breached").status_code == 401
    assert hr.get(base+"/requests?attention=breached&status=Closed").json() == []

    # Newer, unrelated requests must not hide older overdue matches behind the first page.
    with SessionLocal() as db:
        for n in range(55):
            db.add(HROperationRequest(employee_id=emps["other"],created_by=ids["other"],
                category="General",title="Synthetic page filler",description="Test only",
                priority="Medium",status="Submitted",created_at=datetime.utcnow()))
        db.commit()
    assert all(r["sla"]["state"]=="on_track" for r in hr.get(base+"/requests").json())
    overdue = hr.get(base+"/requests?attention=breached&sort=oldest").json()
    assert len(overdue)==4
    assert [r["created_at"] for r in overdue] == sorted(r["created_at"] for r in overdue)
    assert [r["id"] for r in hr.get(base+"/requests?attention=breached&sort=oldest&offset=1&limit=2").json()] == [r["id"] for r in overdue[1:3]]
    assert hr.get(base+"/requests?attention=breached&category=Documentation&search=Urgent").json()[0]["id"] == second_id
    assert other.get(base+"/requests?attention=breached").json()==[]
    assert len(other.get(base+"/requests?attention=unassigned&limit=100").json())==55
    assert len(hr.get(base+"/requests?attention=unassigned&limit=100").json())==56
    assert len(emp.get(base+"/requests?attention=unassigned").json())==1
    assert admin.get(base+"/requests?attention=unassigned").json()==[]
