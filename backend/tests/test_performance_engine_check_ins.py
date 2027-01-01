"""Synthetic continuous OKR check-in authorization and audit regression."""
import base64
import os
import sys
from datetime import datetime, timedelta
from pathlib import Path

def test_performance_engine_check_ins(tmp_path):
    os.environ["DATABASE_URL"] = "sqlite:///" + (tmp_path / "performance_engine.db").as_posix()
    for name in ("PEOPLEOS_ADMIN_EMAIL", "PEOPLEOS_ADMIN_PASSWORD", "PEOPLEOS_MFA_TOTP_SECRET"):
        os.environ.pop(name, None)
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from main import app, hash_password
    from database import SessionLocal
    from models import AuditLog, Employee, PerformanceGoal, PerformanceObjective, PerformanceKeyResult, PerformanceCheckIn, User, UserEmployeeLink
    from fastapi.testclient import TestClient
    from sqlalchemy import event

    password = "Synthetic!CheckIn9"
    salt = b"synthetic-check-in"
    keys = {}
    with SessionLocal() as db:
        objective = PerformanceObjective(title="Synthetic company outcome", cycle="2027-Q1")
        db.add(objective)
        db.flush()
        for name, role in [("hr","hr"), ("manager","manager"), ("employee","employee"), ("other","employee")]:
            user = User(email=name+"-checkin@example.com",role=role,is_active=True,
                        password_hash=hash_password(password,salt),password_salt=base64.urlsafe_b64encode(salt).decode())
            db.add(user)
            db.flush()
            if role == "hr":
                continue
            emp = Employee(employee_id="SYN-"+name.upper(), full_name="Synthetic "+name, email=user.email,
                           department="Test",designation="Analyst",employment_type="Full-Time",
                           date_of_joining=datetime.utcnow()-timedelta(days=30),
                           manager="manager-checkin@example.com" if name=="employee" else None)
            db.add(emp)
            db.flush()
            db.add(UserEmployeeLink(user_id=user.id,employee_id=emp.id))
            if role == "employee":
                goal = PerformanceGoal(employee_id=emp.id,title="Synthetic goal "+name,cycle="2027-Q1",
                                       due_date=datetime.utcnow()-timedelta(days=1),progress=10,status="In Progress")
                db.add(goal)
                db.flush()
                kr = PerformanceKeyResult(objective_id=objective.id,goal_id=goal.id,metric="Completed items",target=10,actual=2)
                db.add(kr)
                db.flush()
                keys[name]=kr.id
        db.commit()
    clients={}
    for name in ("hr","manager","employee","other"):
        c=TestClient(app,raise_server_exceptions=False)
        assert c.post("/auth/login",json={"email":name+"-checkin@example.com","password":password}).status_code==200
        clients[name]=c
    employee,other,manager,hr=(clients[k] for k in ("employee","other","manager","hr"))
    root="/performance-engine/key-results"
    own=root+"/"+str(keys["employee"])+"/check-ins"
    other_path=root+"/"+str(keys["other"])+"/check-ins"
    assert TestClient(app).get(root).status_code==401
    assert len(hr.get(root).json()["items"])==2
    assert [r["id"] for r in employee.get(root).json()["items"]]==[keys["employee"]]
    assert [r["id"] for r in manager.get(root).json()["items"]]==[keys["employee"]]
    assert employee.get(other_path).status_code==404
    assert other.get(own).status_code==404
    assert manager.get(other_path).status_code==404
    data={"request_key":"synthetic-001","reported_actual":5,"confidence":"Blocked","note":"Synthetic evidence","blocker":"Awaiting test input"}
    assert other.post(own,json=data).status_code==404
    assert employee.post(own,json={**data,"blocker":None}).status_code==422
    def failure(*args):
        if args[-1].action=="PERFORMANCE_CHECK_IN_RECORDED":
            raise RuntimeError("synthetic check-in audit failure")
    event.listen(AuditLog,"before_insert",failure)
    try:
        assert employee.post(own,json=data).status_code==500
    finally:
        event.remove(AuditLog,"before_insert",failure)
    result=employee.post(own,json=data)
    assert result.status_code==201,result.text
    assert employee.post(own,json=data).json()["id"]==result.json()["id"]
    assert employee.post(own,json={**data,"reported_actual":6}).status_code==409
    assert len(manager.get(own).json()["items"])==1
    monitored=employee.get(root).json()["items"][0]
    assert monitored["official_actual"]==2
    assert monitored["latest_check_in"]["reported_actual"]==5
    assert monitored["health"]["status"]=="At risk"
    assert any("differs" in r for r in monitored["health"]["reasons"])
    page=employee.get(root).json()
    assert page["ai_enabled"] is False
    attention=page["attention"]
    assert attention["scope"]=="visible_page" and attention["ai_enabled"] is False
    assert {r["category"] for r in attention["items"]}=={"blocked_or_at_risk","overdue","reported_gap"}
    assert all(r["count"]==1 for r in attention["items"])
    assert "Synthetic evidence" not in str(attention) and "Awaiting test input" not in str(attention)
    assert "blocked_or_at_risk" not in {r["category"] for r in other.get(root).json()["attention"]["items"]}
    with SessionLocal() as db:
        db.get(PerformanceKeyResult,keys["employee"]).target=20
        db.commit()
    changed=employee.get(root).json()
    assert "target_changed" in changed["items"][0]["health"]["signals"]
    assert "target_changed" in {r["category"] for r in changed["attention"]["items"]}
    with SessionLocal() as db:
        assert db.query(PerformanceCheckIn).count()==1
        assert db.query(AuditLog).filter_by(action="PERFORMANCE_CHECK_IN_RECORDED").count()==1
        assert db.get(PerformanceKeyResult,keys["employee"]).actual==2
        goal=db.get(PerformanceGoal,db.get(PerformanceKeyResult,keys["employee"]).goal_id)
        goal.deleted_at=datetime.utcnow()
        db.commit()
    assert employee.get(own).status_code==404
    assert employee.post(own,json={**data,"request_key":"synthetic-002"}).status_code==404

    # The 100-row page must remain bounded with no per-key database query.
    from database import engine
    with SessionLocal() as db:
        other_key=db.get(PerformanceKeyResult,keys["other"])
        other_goal=db.get(PerformanceGoal,other_key.goal_id)
        goals=[PerformanceGoal(employee_id=other_goal.employee_id,title="Synthetic scale "+str(i),cycle="2027-Q1",
                   due_date=other_goal.due_date,progress=10,status="In Progress") for i in range(100)]
        db.add_all(goals);db.flush()
        db.add_all(PerformanceKeyResult(objective_id=other_key.objective_id,goal_id=goal.id,
                   metric="Synthetic scale",target=10,actual=2) for goal in goals)
        db.commit()
    statements=[]
    def count_queries(conn,cursor,statement,parameters,context,executemany):
        if statement.lstrip().upper().startswith("SELECT"):
            statements.append(statement)
    event.listen(engine,"before_cursor_execute",count_queries)
    try:
        single=hr.get(root,params={"limit":1})
        first=len(statements);statements.clear()
        large=hr.get(root,params={"limit":100})
        second=len(statements)
    finally:
        event.remove(engine,"before_cursor_execute",count_queries)
    assert single.status_code==large.status_code==200
    assert len(large.json()["items"])==100 and large.json()["has_more"]
    assert second==first and second<=12,(first,second)
    assert len(hr.get(root,params={"offset":100,"limit":100}).json()["items"])==1
    assert employee.get(root).json()["attention"]["items"]==[]
    assert manager.get(root).json()["attention"]["items"]==[]
