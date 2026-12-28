"""Synthetic identity writes: audit atomicity, archive guards and administrator races."""
import base64
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier, Event
from pathlib import Path
from datetime import datetime


def test_admin_write_integrity(tmp_path,monkeypatch):
    os.environ["DATABASE_URL"] = "sqlite:///" + (tmp_path / "admin_write.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL","PEOPLEOS_ADMIN_PASSWORD","PEOPLEOS_MFA_TOTP_SECRET"):
        os.environ.pop(key,None)
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
    from main import app, hash_password
    from database import SessionLocal
    from models import AuditLog, Employee, User, UserEmployeeLink, UserSession
    from sqlalchemy import event
    from fastapi.testclient import TestClient
    password = "Synthetic!Account9"
    salt = b"synthetic-account-admin"
    ids = {}
    employee_ids = []
    with SessionLocal() as db:
        for name,role in [("admin-a","admin"),("admin-b","admin"),("employee","employee"),("race","employee")]:
            user = User(email=name+"@example.com",role=role,is_active=True,
                        password_hash=hash_password(password,salt),password_salt=base64.urlsafe_b64encode(salt).decode())
            db.add(user)
            db.flush()
            ids[name] = user.id
        for index,active in enumerate((True,False)):
            employee = Employee(employee_id=f"SYN-ACCOUNT-{index}",full_name=f"Synthetic profile {index}",
                                email=f"synthetic-profile-{index}@example.com",department="Test",designation="Analyst",
                                employment_type="Full-Time",date_of_joining=datetime.utcnow(),is_active=active,
                                status="Active" if active else "Inactive")
            db.add(employee)
            db.flush()
            employee_ids.append(employee.id)
        db.commit()
    clients = {}
    for name in ids:
        c = TestClient(app,raise_server_exceptions=False)
        assert c.post("/auth/login",json={"email":name+"@example.com","password":password}).status_code == 200
        clients[name] = c
    admin,other,employee = (clients[k] for k in ("admin-a","admin-b","employee"))
    # A failed login audit must not leave a usable or orphaned session.
    with SessionLocal() as db:
        session_count = db.query(UserSession).count()
    def login_audit_failure(*args):
        if args[-1].action == "LOGIN_SUCCESS":
            raise RuntimeError("synthetic login audit failure")
    event.listen(AuditLog,"before_insert",login_audit_failure)
    try:
        isolated = TestClient(app,raise_server_exceptions=False)
        rejected = isolated.post("/auth/login",json={"email":"employee@example.com","password":password})
        assert rejected.status_code == 500
        assert "set-cookie" not in rejected.headers
    finally:
        event.remove(AuditLog,"before_insert",login_audit_failure)
    with SessionLocal() as db:
        assert db.query(UserSession).count() == session_count
    assert employee.get("/auth/me").status_code == 200
    url = f"/users/{ids['employee']}"
    def failure(*args):
        if args[-1].module == "Users & Roles":
            raise RuntimeError("synthetic account audit failure")
    event.listen(AuditLog,"before_insert",failure)
    try:
        assert admin.put(url,json={"is_active":False}).status_code == 500
        assert admin.delete(url).status_code == 500
        assert admin.put(url+"/employee",json={"employee_id":employee_ids[0]}).status_code == 500
        assert admin.post("/users",json={"email":"rolled-back@example.com","password":password,"role":"employee"}).status_code == 500
    finally:
        event.remove(AuditLog,"before_insert",failure)
    assert employee.get("/auth/me").status_code == 200
    with SessionLocal() as db:
        assert db.get(User,ids["employee"]).is_active
        assert db.get(User,ids["employee"]).deleted_at is None
        assert db.query(UserEmployeeLink).count() == 0
        assert db.query(User).filter_by(email="rolled-back@example.com").first() is None
    assert admin.put(url+"/employee",json={"employee_id":employee_ids[1]}).status_code == 404
    initial=next(u for u in admin.get("/users").json() if u["id"]==ids["employee"])
    assert admin.put(url+"/employee",json={"employee_id":employee_ids[0],"expected_updated_at":initial["updated_at"]}).status_code == 200
    assert admin.put(url,json={"is_active":False,"expected_updated_at":initial["updated_at"]}).status_code == 409
    assert employee.get("/auth/me").status_code == 401
    assert employee.post("/auth/login",json={"email":"employee@example.com","password":password}).status_code == 200
    assert admin.delete(url).status_code == 200
    assert all(u["id"]!=ids["employee"] for u in admin.get("/users").json())
    archived=admin.get("/users?archived=true").json()
    assert [u["id"] for u in archived]==[ids["employee"]]
    assert employee.get("/auth/me").status_code == 401
    assert admin.put(url,json={"is_active":True}).status_code == 404
    assert admin.put(url+"/employee",json={"employee_id":employee_ids[0]}).status_code == 404
    assert admin.delete(url).status_code == 404
    event.listen(AuditLog,"before_insert",failure)
    try:
        assert admin.post(url+"/restore").status_code == 500
    finally:
        event.remove(AuditLog,"before_insert",failure)
    assert employee.post("/auth/login",json={"email":"employee@example.com","password":password}).status_code == 401
    assert admin.post(url+"/restore",params={"expected_updated_at":archived[0]["updated_at"]}).status_code == 200
    assert admin.get("/users?archived=true").json()==[]
    assert employee.post("/auth/login",json={"email":"employee@example.com","password":password}).status_code == 200
    # A password change racing with an already validated login must revoke that session.
    import main
    validating, changing, proceed = Event(), Event(), Event()
    old_verify, old_begin = main.verify_password, main.begin_admin_write
    def pause_verify(*args, **kwargs):
        result = old_verify(*args, **kwargs)
        validating.set()
        assert proceed.wait(10)
        return result
    def signal_change(*args, **kwargs):
        changing.set()
        return old_begin(*args, **kwargs)
    racing = TestClient(app,raise_server_exceptions=False)
    new_password = "Synthetic!Changed9"
    with monkeypatch.context() as mp:
        mp.setattr(main,"verify_password",pause_verify)
        mp.setattr(main,"begin_admin_write",signal_change)
        with ThreadPoolExecutor(max_workers=2) as pool:
            first = pool.submit(racing.post,"/auth/login",json={"email":"race@example.com","password":password})
            try:
                assert validating.wait(10)
                second = pool.submit(admin.put,f"/users/{ids['race']}",json={"password":new_password})
                assert changing.wait(10)
            finally:
                proceed.set()
            assert first.result(timeout=20).status_code == 200
            assert second.result(timeout=20).status_code == 200
    assert racing.get("/auth/me").status_code == 401
    assert racing.post("/auth/login",json={"email":"race@example.com","password":password}).status_code == 401
    assert racing.post("/auth/login",json={"email":"race@example.com","password":new_password}).status_code == 200
    barrier = Barrier(2)
    def disable(client,target):
        barrier.wait(timeout=5)
        return client.put(f"/users/{target}",json={"is_active":False}).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        first = pool.submit(disable,admin,ids["admin-b"])
        second = pool.submit(disable,other,ids["admin-a"])
        statuses = sorted([first.result(timeout=20),second.result(timeout=20)])
    assert statuses == [200,401], statuses
    with SessionLocal() as db:
        assert db.query(User).filter(User.role=="admin",User.deleted_at.is_(None),User.is_active.is_(True)).count() == 1
