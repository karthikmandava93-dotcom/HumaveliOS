import os
import tempfile
from pathlib import Path
import sys

_TMP_DB = Path(tempfile.gettempdir()) / "humavelios_phase1_test.db"
if _TMP_DB.exists():
    _TMP_DB.unlink()

os.environ["DATABASE_URL"] = f"sqlite:///{_TMP_DB.as_posix()}"
os.environ["PEOPLEOS_ADMIN_EMAIL"] = "admin@humavelios.cv"
os.environ["PEOPLEOS_ADMIN_PASSWORD"] = "Adm1n#StrongPass2026"

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402
from database import SessionLocal  # noqa: E402
from main import app  # noqa: E402
from migrate import downgrade, upgrade  # noqa: E402
from models import AuditLog, User  # noqa: E402
from security import AUTH_COOKIE_NAME, auth_rate_limiter  # noqa: E402


def login_as(identifier: str, password: str):
    c = TestClient(app)
    resp = c.post("/auth/login", json={"identifier": identifier, "password": password})
    return c, resp


def setup_function():
    auth_rate_limiter.reset()


def test_01_security_headers_and_httponly_cookie_session():
    admin_c, resp = login_as("admin@humavelios.cv", "Adm1n#StrongPass2026")
    assert resp.status_code == 200
    assert resp.headers.get("x-content-type-options") == "nosniff"
    assert resp.headers.get("x-frame-options") == "DENY"
    assert "max-age=" in (resp.headers.get("strict-transport-security") or "")
    set_cookie = resp.headers.get("set-cookie", "")
    assert f"{AUTH_COOKIE_NAME}=" in set_cookie
    assert "httponly" in set_cookie.lower()
    assert "samesite=lax" in set_cookie.lower()

    me_resp = admin_c.get("/auth/me")
    assert me_resp.status_code == 200
    assert me_resp.json()["email"] == "admin@humavelios.cv"
    assert me_resp.json()["role"] == "admin"

    out_resp = admin_c.post("/auth/logout")
    assert out_resp.status_code == 200
    assert admin_c.get("/auth/me").status_code == 401


def test_02_provision_roles_authorization_matrix_and_denied_audit_logging():
    admin_c, resp = login_as("admin@humavelios.cv", "Adm1n#StrongPass2026")
    assert resp.status_code == 200

    # Weak password rejected
    weak_resp = admin_c.post(
        "/users",
        json={"email": "weak@humavelios.cv", "password": "password123", "role": "employee"},
    )
    assert weak_resp.status_code == 400

    # Admin provisions HR & Manager accounts
    assert admin_c.post(
        "/users",
        json={"email": "hr@humavelios.cv", "password": "Str0ng#UserPass2026", "role": "hr"},
    ).status_code == 201
    assert admin_c.post(
        "/users",
        json={"email": "manager@humavelios.cv", "password": "Str0ng#UserPass2026", "role": "manager"},
    ).status_code == 201

    hr_c, hr_login = login_as("hr@humavelios.cv", "Str0ng#UserPass2026")
    assert hr_login.status_code == 200

    # HR creates employee record (Admin is strictly separated from HR people records)
    emp_resp = hr_c.post(
        "/employees",
        json={
            "employee_id": "EMP-9001",
            "full_name": "Riya Kulkarni",
            "email": "riya.k@humavelios.cv",
            "department": "Engineering",
            "designation": "Frontend Engineer",
            "employment_type": "Full-Time",
            "date_of_joining": "2026-01-15",
            "status": "Active",
            "location": "Pune",
        },
    )
    assert emp_resp.status_code == 201
    emp_pk = emp_resp.json()["id"]

    assert admin_c.post(
        "/users",
        json={
            "email": "riya.k@humavelios.cv",
            "password": "Str0ng#UserPass2026",
            "role": "employee",
            "employee_id": emp_pk,
        },
    ).status_code == 201

    emp_c, emp_login = login_as("EMP-9001", "Str0ng#UserPass2026")
    assert emp_login.status_code == 200
    assert emp_login.json()["user"]["role"] == "employee"

    mgr_c, mgr_login = login_as("manager@humavelios.cv", "Str0ng#UserPass2026")
    assert mgr_login.status_code == 200
    anon_c = TestClient(app)

    # Full role-by-endpoint authorization matrix (including strict Admin/HR separation)
    matrix = [
        ("GET", "/audit-logs", {anon_c: 401, emp_c: 403, mgr_c: 403, hr_c: 403, admin_c: 200}),
        ("GET", "/users", {anon_c: 401, emp_c: 403, mgr_c: 403, hr_c: 403, admin_c: 200}),
        ("GET", "/users/employee-link-options", {anon_c: 401, emp_c: 403, mgr_c: 403, hr_c: 403, admin_c: 200}),
        ("GET", "/employees", {anon_c: 401, emp_c: 403, mgr_c: 200, hr_c: 200, admin_c: 403}),
        ("GET", "/employees/me", {anon_c: 401, emp_c: 200}),
        ("GET", "/candidates", {anon_c: 401, emp_c: 403, mgr_c: 403, hr_c: 200, admin_c: 403}),
        ("GET", "/onboarding/summary", {anon_c: 401, emp_c: 403, mgr_c: 200, hr_c: 200, admin_c: 200}),
        ("GET", "/analytics/summary", {anon_c: 401, emp_c: 403, mgr_c: 200, hr_c: 200, admin_c: 200}),
    ]
    for method, route, expectations in matrix:
        for actor_client, expected in expectations.items():
            r = actor_client.request(method, route)
            assert r.status_code == expected, f"{method} {route} expected {expected}, got {r.status_code}"

    lookup = admin_c.get("/users/employee-link-options?search=EMP-9001")
    assert lookup.status_code == 200
    assert lookup.json() == [{"id": emp_pk, "full_name": "Riya Kulkarni", "employee_id": "EMP-9001"}]
    assert admin_c.get("/employees/search").status_code == 403

    # Audit log is append-only
    assert admin_c.delete("/audit-logs").status_code in {403, 405}

    logs_resp = admin_c.get("/audit-logs?limit=200")
    assert logs_resp.status_code == 200
    logs = logs_resp.json()
    assert len(logs) > 0
    emp_created = [l for l in logs if l["action"] == "EMPLOYEE_CREATED"]
    assert emp_created and emp_created[0]["actor_email"] == "hr@humavelios.cv"
    assert emp_created[0]["actor_role"] == "hr"
    assert emp_created[0]["after"]["employee_id"] == "EMP-9001"
    denied_logs = [l for l in logs if l["action"] == "AUTHZ_DENIED" and l["result"] == "denied"]
    assert len(denied_logs) >= 1
    serialized_all = str(logs)
    assert "Str0ng#UserPass2026" not in serialized_all
    assert "Adm1n#StrongPass2026" not in serialized_all


def test_03_session_revocation_on_deactivation_and_last_admin_protection():
    admin_c, _ = login_as("admin@humavelios.cv", "Adm1n#StrongPass2026")
    hr_c, _ = login_as("hr@humavelios.cv", "Str0ng#UserPass2026")
    assert hr_c.get("/auth/me").status_code == 200

    users = admin_c.get("/users").json()
    admin_user = next(u for u in users if u["email"] == "admin@humavelios.cv")
    hr_user = next(u for u in users if u["email"] == "hr@humavelios.cv")

    assert admin_c.delete(f"/users/{admin_user['id']}").status_code == 400
    assert admin_c.put(f"/users/{admin_user['id']}", json={"is_active": False}).status_code == 400
    assert admin_c.put(f"/users/{admin_user['id']}", json={"role": "hr"}).status_code == 400

    deact = admin_c.put(f"/users/{hr_user['id']}", json={"is_active": False})
    assert deact.status_code == 200
    assert hr_c.get("/auth/me").status_code == 401

    del_resp = admin_c.delete(f"/users/{hr_user['id']}")
    assert del_resp.status_code == 200
    remaining_emails = [u["email"] for u in admin_c.get("/users").json()]
    assert "hr@humavelios.cv" not in remaining_emails

    restore_resp = admin_c.post(f"/users/{hr_user['id']}/restore")
    assert restore_resp.status_code == 200
    assert restore_resp.json()["is_active"] is True


def test_04_generic_recovery_no_enumeration_and_login_lockout():
    anon_c = TestClient(app)

    fu = anon_c.post("/auth/forgot-username", json={"identifier": "EMP-9001"})
    assert fu.status_code == 200
    body = fu.json()
    assert "username" not in body
    assert "riya.k@humavelios.cv" not in str(body)

    fp_real = anon_c.post("/auth/forgot-password", json={"email": "admin@humavelios.cv"}).json()
    fp_fake = anon_c.post("/auth/forgot-password", json={"email": "nobody@humavelios.cv"}).json()
    assert fp_real["message"] == fp_fake["message"]
    assert "reset_token" not in fp_real

    for _ in range(5):
        r = anon_c.post("/auth/login", json={"identifier": "admin@humavelios.cv", "password": "WrongPassword#1"})
        assert r.status_code == 401
    locked = anon_c.post("/auth/login", json={"identifier": "admin@humavelios.cv", "password": "Adm1n#StrongPass2026"})
    assert locked.status_code == 429


def test_05_reversible_migration_down_and_up():
    downgrade()
    upgrade()
    with SessionLocal() as db:
        assert db.query(User).count() >= 1
        assert db.query(AuditLog).count() >= 1


def test_06_recovery_rate_limits_and_token_invalidation(monkeypatch):
    import main
    from models import PasswordResetToken
    delivered = []
    monkeypatch.setattr(main, "_send_reset_email", lambda email, token, **kw: delivered.append(token) or True)
    monkeypatch.setenv("EXPOSE_RESET_TOKEN", "1")
    admin, resp = login_as("admin@humavelios.cv", "Adm1n#StrongPass2026")
    assert resp.status_code == 200
    account = "recovery-test@humavelios.cv"
    old_password = "Recover!Old2026"
    new_password = "Recover!New2026"
    assert admin.post("/users", json={"email": account, "password": old_password, "role": "employee"}).status_code == 201
    worker, resp = login_as(account, old_password)
    assert resp.status_code == 200
    anon = TestClient(app)
    real = anon.post("/auth/forgot-password", json={"email": account})
    fake = anon.post("/auth/forgot-password", json={"email": "missing-recovery@humavelios.cv"})
    assert real.json() == fake.json()
    assert "reset_token" not in real.json()
    assert anon.post("/auth/forgot-password", json={"email": account}).status_code == 200
    first, second = delivered
    from sqlalchemy import event
    def fail_reset_audit(*args):
        if args[-1].action == "PASSWORD_RESET_COMPLETED":
            raise RuntimeError("synthetic reset audit failure")
    event.listen(AuditLog, "before_insert", fail_reset_audit)
    try:
        failing = TestClient(app, raise_server_exceptions=False)
        assert failing.post("/auth/reset-password", json={"token": first, "new_password": new_password}).status_code == 500
    finally:
        event.remove(AuditLog, "before_insert", fail_reset_audit)
    assert worker.get("/auth/me").status_code == 200
    assert anon.post("/auth/reset-password", json={"token": first, "new_password": new_password}).status_code == 200
    assert worker.get("/auth/me").status_code == 401
    for token in (first, second):
        assert anon.post("/auth/reset-password", json={"token": token, "new_password": old_password}).status_code == 400
    worker, resp = login_as(account, new_password)
    assert resp.status_code == 200
    assert anon.post("/auth/forgot-password", json={"email": account}).status_code == 200
    uid = next(u["id"] for u in admin.get("/users").json() if u["email"] == account)
    assert admin.put(f"/users/{uid}", json={"password": old_password}).status_code == 200
    assert worker.get("/auth/me").status_code == 401
    assert anon.post("/auth/reset-password", json={"token": delivered[-1], "new_password": new_password}).status_code == 400
    for route, payload in [
        ("/auth/forgot-password", {"email": "missing-recovery@humavelios.cv"}),
        ("/auth/forgot-username", {"identifier": "missing"}),
        ("/auth/reset-password", {"token": "invalid", "new_password": new_password}),
    ]:
        auth_rate_limiter.reset()
        for _ in range(auth_rate_limiter.max_ip_requests):
            assert anon.post(route, json=payload).status_code in (200, 400)
        assert anon.post(route, json=payload).status_code == 429


def test_07_cookie_only_mfa_and_expired_session(monkeypatch):
    import base64
    import hashlib
    import hmac
    import struct
    from datetime import datetime, timedelta
    import rbac_engine
    from models import UserSession
    from security import hash_session_token
    key = b"synthetic-ci-mfa-key!"
    secret = base64.b32encode(key).decode("ascii")
    monkeypatch.setenv("PEOPLEOS_MFA_TOTP_SECRET", secret)
    fixed_time = 1800000000
    monkeypatch.setattr(rbac_engine.time, "time", lambda: fixed_time)

    def code_for(counter):
        digest = hmac.new(key, struct.pack(">Q", counter), hashlib.sha1).digest()
        offset = digest[-1] & 15
        return f"{(struct.unpack('>I', digest[offset:offset+4])[0] & 0x7fffffff) % 1000000:06d}"

    current = fixed_time // 30
    code = code_for(current)
    stale = code_for(current - 5)
    assert not rbac_engine.verify_totp_code(secret, stale)
    assert not rbac_engine.verify_totp_code(secret, "１２３４５６")
    client = TestClient(app)
    payload = {"identifier": "admin@humavelios.cv", "password": "Adm1n#StrongPass2026", "session_mode": "cookie"}
    assert client.post("/auth/login", json=payload).status_code == 401
    assert client.post("/auth/login", json={**payload, "mfa_code": stale}).status_code == 401
    assert client.post("/auth/login", json={**payload, "mfa_code": "invalid"}).status_code == 401
    response = client.post("/auth/login", json={**payload, "mfa_code": code})
    assert response.status_code == 200
    assert "access_token" not in response.json()
    assert "httponly" in response.headers["set-cookie"].lower()
    assert client.get("/auth/me").status_code == 200
    token = client.cookies.get(AUTH_COOKIE_NAME)
    with SessionLocal() as db:
        session = db.query(UserSession).filter(UserSession.token_hash == hash_session_token(token)).one()
        session.expires_at = datetime.utcnow() - timedelta(seconds=1)
        db.commit()
    assert client.get("/auth/me").status_code == 401
    assert TestClient(app).get("/auth/me", headers={"Authorization": "Bearer " + token}).status_code == 401


def test_08_rate_limiter_concurrent_requests_and_cleanup(monkeypatch):
    from concurrent.futures import ThreadPoolExecutor
    from fastapi import HTTPException
    from security import AuthRateLimiter
    import security
    limiter = AuthRateLimiter(max_ip_requests=5, window_seconds=10, lockout_seconds=10)
    clock = [100.0]
    monkeypatch.setattr(security.time, "monotonic", lambda: clock[0])

    def attempt(_):
        try:
            limiter.check_ip_rate("synthetic-ip", "login")
            return 200
        except HTTPException as exc:
            return exc.status_code

    with ThreadPoolExecutor(max_workers=12) as pool:
        results = list(pool.map(attempt, range(30)))
    assert results.count(200) == 5
    assert results.count(429) == 25
    clock[0] += 61
    limiter.check_ip_rate("new-ip", "login")
    assert "login:synthetic-ip" not in limiter._ip_hits


def test_09_session_verification_read_path_and_revocation():
    from datetime import datetime, timedelta
    from sqlalchemy import event
    from database import engine
    from models import UserSession
    from security import hash_session_token, verify_session_token
    client, response = login_as("admin@humavelios.cv", "Adm1n#StrongPass2026")
    assert response.status_code == 200
    token = client.cookies.get(AUTH_COOKIE_NAME)
    statements = []

    def record(conn, cursor, statement, parameters, context, executemany):
        statements.append(statement.strip().split()[0].upper())

    event.listen(engine, "before_cursor_execute", record)
    try:
        with SessionLocal() as db:
            assert verify_session_token(db, token) is not None
            assert statements == ["SELECT"]
        with SessionLocal() as db:
            row = db.query(UserSession).filter(UserSession.token_hash == hash_session_token(token)).one()
            row.last_seen_at = datetime.utcnow() - timedelta(minutes=6)
            expiry = row.expires_at
            db.commit()
        statements.clear()
        with SessionLocal() as db:
            assert verify_session_token(db, token) is not None
            assert statements.count("UPDATE") == 1
        with SessionLocal() as db:
            row = db.query(UserSession).filter(UserSession.token_hash == hash_session_token(token)).one()
            assert row.last_seen_at > datetime.utcnow() - timedelta(minutes=1)
            assert row.expires_at == expiry
            row.revoked_at = datetime.utcnow()
            db.commit()
        statements.clear()
        with SessionLocal() as db:
            assert verify_session_token(db, token) is None
            assert statements == ["SELECT"]
        assert client.get("/auth/me").status_code == 401
    finally:
        event.remove(engine, "before_cursor_execute", record)
