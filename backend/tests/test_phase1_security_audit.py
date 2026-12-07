import os
import tempfile
from pathlib import Path
import pytest

_TMP_DB = Path(tempfile.gettempdir()) / "humavelios_phase1_test.db"
if _TMP_DB.exists():
    _TMP_DB.unlink()

os.environ["DATABASE_URL"] = f"sqlite:///{_TMP_DB.as_posix()}"
os.environ["PEOPLEOS_ADMIN_EMAIL"] = "admin@humavelios.cv"
os.environ["PEOPLEOS_ADMIN_PASSWORD"] = "Adm1n#StrongPass2026"

import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402
from database import SessionLocal  # noqa: E402
from main import app  # noqa: E402
from migrate import downgrade, upgrade  # noqa: E402
from models import AuditLog, Employee, User  # noqa: E402
from security import AUTH_COOKIE_NAME, auth_rate_limiter  # noqa: E402

client = TestClient(app)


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

    # Cookie-based authenticated /auth/me works without Authorization header
    me_resp = admin_c.get("/auth/me")
    assert me_resp.status_code == 200
    assert me_resp.json()["email"] == "admin@humavelios.cv"
    assert me_resp.json()["role"] == "admin"

    # Logout revokes DB session immediately
    out_resp = admin_c.post("/auth/logout")
    assert out_resp.status_code == 200
    after_out = admin_c.get("/auth/me")
    assert after_out.status_code == 401


def test_02_provision_roles_authorization_matrix_and_denied_audit_logging():
    admin_c, resp = login_as("admin@humavelios.cv", "Adm1n#StrongPass2026")
    assert resp.status_code == 200

    # Provision HR first so HR creates employee record while Admin is blocked (403) from HR roster
    assert admin_c.post("/users", json={"email": "hr@humavelios.cv", "password": "Str0ng#UserPass2026", "role": "hr"}).status_code == 201
    assert admin_c.post("/users", json={"email": "manager@humavelios.cv", "password": "Str0ng#UserPass2026", "role": "manager"}).status_code == 201
    _hr_tmp, _ = login_as("hr@humavelios.cv", "Str0ng#UserPass2026")
    emp_resp = _hr_tmp.post(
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

    # Weak password must be rejected
    weak_resp = admin_c.post(
        "/users",
        json={"email": "weak@humavelios.cv", "password": "password123", "role": "employee"},
    )
    assert weak_resp.status_code == 400

    # Create HR, Manager, and Employee users linked to EMP-9001
    for email, role, emp_link in [
        ("riya.k@humavelios.cv", "employee", emp_pk),
    ]:
        u_resp = admin_c.post(
            "/users",
            json={
                "email": email,
                "password": "Str0ng#UserPass2026",
                "role": role,
                "employee_id": emp_link,
            },
        )
        assert u_resp.status_code == 201, u_resp.text

    # Employee can log in using Employee ID (EMP-9001)
    emp_c, emp_login = login_as("EMP-9001", "Str0ng#UserPass2026")
    assert emp_login.status_code == 200
    assert emp_login.json()["user"]["role"] == "employee"

    hr_c, hr_login = login_as("hr@humavelios.cv", "Str0ng#UserPass2026")
    assert hr_login.status_code == 200
    mgr_c, mgr_login = login_as("manager@humavelios.cv", "Str0ng#UserPass2026")
    assert mgr_login.status_code == 200
    anon_c = TestClient(app)

    # Role-by-endpoint authorization matrix
    matrix = [
        ("GET", "/audit-logs", {anon_c: 401, emp_c: 403, mgr_c: 403, hr_c: 403, admin_c: 200}),
        ("GET", "/users", {anon_c: 401, emp_c: 403, mgr_c: 403, hr_c: 403, admin_c: 200}),
        ("GET", "/employees", {anon_c: 401, emp_c: 403, mgr_c: 200, hr_c: 200, admin_c: 403}),
        ("GET", "/employees/me", {anon_c: 401, emp_c: 200}),
        ("GET", "/candidates", {anon_c: 401, emp_c: 403, mgr_c: 403, hr_c: 200, admin_c: 200}),
        ("GET", "/onboarding/summary", {anon_c: 401, emp_c: 403, mgr_c: 200, hr_c: 200, admin_c: 200}),
        ("GET", "/analytics/summary", {anon_c: 401, emp_c: 403, mgr_c: 200, hr_c: 200, admin_c: 200}),
    ]
    for method, route, expectations in matrix:
        for actor_client, expected in expectations.items():
            r = actor_client.request(method, route)
            assert r.status_code == expected, f"{method} {route} expected {expected}, got {r.status_code}"

    # Audit log is append-only (no PUT/DELETE route)
    assert admin_c.delete("/audit-logs").status_code in {403, 405}

    # Verify audit entries captured real actor, denied 403s, and zero secrets
    logs_resp = admin_c.get("/audit-logs?limit=200")
    assert logs_resp.status_code == 200
    logs = logs_resp.json()
    assert len(logs) > 0
    emp_created = [l for l in logs if l["action"] == "EMPLOYEE_CREATED"]
    assert emp_created and emp_created[0]["actor_email"] == "admin@humavelios.cv"
    assert emp_created[0]["actor_role"] == "admin"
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

    # Last-admin protection (HV-08)
    assert admin_c.delete(f"/users/{admin_user['id']}").status_code == 400
    assert admin_c.put(f"/users/{admin_user['id']}", json={"is_active": False}).status_code == 400
    assert admin_c.put(f"/users/{admin_user['id']}", json={"role": "hr"}).status_code == 400

    # Deactivating HR immediately revokes HR session on next request
    deact = admin_c.put(f"/users/{hr_user['id']}", json={"is_active": False})
    assert deact.status_code == 200
    assert hr_c.get("/auth/me").status_code == 401

    # Soft delete & 30-day restore (HV-08)
    del_resp = admin_c.delete(f"/users/{hr_user['id']}")
    assert del_resp.status_code == 200
    remaining_emails = [u["email"] for u in admin_c.get("/users").json()]
    assert "hr@humavelios.cv" not in remaining_emails

    restore_resp = admin_c.post(f"/users/{hr_user['id']}/restore")
    assert restore_resp.status_code == 200
    assert restore_resp.json()["is_active"] is True


def test_04_generic_recovery_no_enumeration_and_login_lockout():
    anon_c = TestClient(app)

    # Forgot username never returns email address
    fu = anon_c.post("/auth/forgot-username", json={"identifier": "EMP-9001"})
    assert fu.status_code == 200
    body = fu.json()
    assert "username" not in body
    assert "riya.k@humavelios.cv" not in str(body)

    # Forgot password returns identical generic message for real & fake accounts
    fp_real = anon_c.post("/auth/forgot-password", json={"email": "admin@humavelios.cv"}).json()
    fp_fake = anon_c.post("/auth/forgot-password", json={"email": "nobody@humavelios.cv"}).json()
    assert fp_real["message"] == fp_fake["message"]
    assert "reset_token" not in fp_real

    # Repeated failed logins trigger 429 lockout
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
