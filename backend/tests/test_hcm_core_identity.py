"""Synthetic identity health and shared contract acceptance; no real accounts."""
import os
import sys
from pathlib import Path
from datetime import datetime, timedelta, timezone


def test_hcm_identity_contract_and_monitor(tmp_path):
    os.environ["DATABASE_URL"] = "sqlite:///" + (tmp_path / "hcm.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL", "PEOPLEOS_ADMIN_PASSWORD", "PEOPLEOS_MFA_TOTP_SECRET"):
        os.environ.pop(key, None)
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from fastapi.testclient import TestClient
    from main import app
    from database import SessionLocal
    from models import User, Employee, UserEmployeeLink, UserSession, AuditLog
    from security import create_user_session, AUTH_COOKIE_NAME
    from hcm_core_router import identity_health
    import json

    now = datetime.now(timezone.utc).replace(tzinfo=None)
    ids, tokens = {}, {}
    with SessionLocal() as db:
        for name, role, active in (("admin", "admin", True), ("hr", "hr", True),
                                    ("employee", "employee", True), ("manager", "manager", True),
                                    ("inactive", "employee", False)):
            u = User(email=name+"-private@example.invalid", role=role, is_active=active,
                     password_hash="FIXTURE_HASH", password_salt="FIXTURE_SALT")
            db.add(u); db.flush(); ids[name] = u.id
            token, _, _ = create_user_session(db, u, commit=False)
            tokens[name] = token
        emp = Employee(employee_id="SYN-EMP", full_name="Private Employee", email="employee-private@example.invalid",
            department="Operations", designation="Analyst", employment_type="Full-Time",
            date_of_joining=now, is_active=True, status="Active")
        db.add(emp); db.flush(); emp_id=emp.id
        db.add(UserEmployeeLink(user_id=ids["employee"], employee_id=emp_id))
        # Manager email matches a profile, but no explicit link: the new contract
        # does not silently infer a canonical employee identity.
        db.add(Employee(employee_id="SYN-MGR",full_name="Private Manager",email="manager-private@example.invalid",
                        department="Operations",designation="Manager",employment_type="Full-Time",date_of_joining=now))
        for name, count in (("admin", 3), ("employee", 3)):
            user = db.get(User, ids[name])
            for _ in range(count):
                _, session, _ = create_user_session(db, user, commit=False)
                session.ip_address = "203.0.113.19"; session.user_agent="PRIVATE_AGENT"
        # Expired/revoked rows and future rows do not inflate counts.
        for name, delta, revoked in (("expired", -1, None), ("revoked", 20, now), ("future", 20, None)):
            db.add(UserSession(session_id=name, token_hash=name, user_id=ids["admin"],
                expires_at=now+timedelta(hours=delta), revoked_at=revoked,
                created_at=now+timedelta(hours=1) if name=="future" else now-timedelta(hours=1),
                last_seen_at=now))
        for i in range(5):
            db.add(AuditLog(actor_email="spoof-private@example.invalid", action="LOGIN_FAILED",
                           module="Authentication", result="denied", created_at=now-timedelta(minutes=i)))
        for stamp in (now-timedelta(hours=25), now+timedelta(hours=1)):
            db.add(AuditLog(actor_email="spoof-private@example.invalid",action="LOGIN_FAILED",
                           module="Authentication",result="denied",created_at=stamp))
        db.commit()
        health=identity_health(db,now+timedelta(seconds=1))
        assert health["active_accounts"]==4 and health["unexpired_sessions"]==10
        assert health["failed_logins_24h"]==5
        assert {x["code"]:x["count"] for x in health["signals"]}=={
            "inactive_account_session_rows":1,"privileged_concurrent_sessions":1,
            "repeated_failed_identifiers":1,"multiple_concurrent_sessions":2,
            "missing_active_employee_link":1}
        raw=json.dumps(health)
        for secret in ("private@example", "PRIVATE_AGENT", "203.0.113.19", "FIXTURE_HASH"):
            assert secret not in raw
    anon=TestClient(app)
    assert anon.get("/hcm-core/v1/context").status_code==401
    assert anon.get("/hcm-core/v1/identity/health").status_code==401
    for name in ("admin", "hr", "employee", "manager"):
        client=TestClient(app)
        client.cookies.set(AUTH_COOKIE_NAME,tokens[name])
        resp=client.get("/hcm-core/v1/context")
        assert resp.status_code==200,resp.text
        body=resp.json()
        assert resp.headers["cache-control"]=="no-store"
        assert body["principal"]=={"user_id":ids[name],"role":name,
            "employee_id":emp_id if name=="employee" else None,
            "employee_link":"active" if name=="employee" else "unavailable"}
        assert "private" not in resp.text and tokens[name] not in resp.text
        response=client.get("/hcm-core/v1/identity/health")
        assert response.status_code==(200 if name=="admin" else 403),response.text
        if name=="admin":
            assert response.headers["cache-control"]=="no-store"
            assert response.json()["mode"]=="rules_v1"
    admin=TestClient(app)
    admin.cookies.set(AUTH_COOKIE_NAME,tokens["admin"])
    with SessionLocal() as db:
        u=db.get(User,ids["admin"]);u.role="hr";db.commit()
    assert admin.get("/hcm-core/v1/identity/health").status_code==403
    assert admin.get("/hcm-core/v1/context").json()["principal"]["role"]=="hr"
    with SessionLocal() as db:
        u=db.get(User,ids["admin"]);u.is_active=False;db.commit()
    assert admin.get("/hcm-core/v1/context").status_code==401
