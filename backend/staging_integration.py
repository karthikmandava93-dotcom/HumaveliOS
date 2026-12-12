"""One-shot API integration check against the dedicated synthetic Neon staging DB.

No credentials are printed or persisted. Never changes a .env file or deploys an app.
Synthetic test users, goals, signals and audit records remain for inspection.
"""
import base64
from datetime import datetime, timedelta
from getpass import getpass
import os
import secrets
import sys
from pathlib import Path
import traceback

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

STAGING_HOST = "ep-dark-band-bicbna66.c-5.ap-southeast-1.aws.neon.tech"
STAGING_DB = "humavelios_staging"


def validate_target(raw):
    url = make_url(raw)
    if (url.drivername not in {"postgresql", "postgresql+psycopg2"} or
            url.host != STAGING_HOST or url.database != STAGING_DB or
            url.port not in (None, 5432) or not url.username or not url.password):
        raise ValueError("Only the verified direct staging endpoint is accepted")
    if set(url.query) - {"sslmode", "channel_binding"}:
        raise ValueError("Unexpected connection options")
    if url.query.get("sslmode") not in {"require", "verify-ca", "verify-full"}:
        raise ValueError("TLS is required")
    if url.query.get("channel_binding", "prefer") not in {"require", "prefer"}:
        raise ValueError("Unexpected channel binding option")
    return url.set(drivername="postgresql+psycopg2")


def check(condition, label):
    if not condition:
        raise RuntimeError(label)
    print("PASS:", label, flush=True)


def run(raw):
    url = validate_target(raw)
    probe = create_engine(url, connect_args={"connect_timeout": 10})
    try:
        with probe.connect() as con:
            con.exec_driver_sql("SET TRANSACTION READ ONLY")
            check(con.scalar(text("SELECT current_database()")) == STAGING_DB, "Staging database identity")
            check(int(con.scalar(text("SHOW server_version_num"))) // 10000 == 18, "PostgreSQL 18")
            check(con.scalar(text("SELECT count(*) FROM employees WHERE employee_id = 'STAGING-001' AND email = 'staging-employee@example.com'")) == 1, "Synthetic staging marker")
    finally:
        probe.dispose()
    os.environ["DATABASE_URL"] = url.render_as_string(hide_password=False)
    # Prevent local .env admin/MFA settings from being used in the test.
    for key in ("PEOPLEOS_ADMIN_EMAIL", "PEOPLEOS_ADMIN_PASSWORD", "PEOPLEOS_MFA_TOTP_SECRET", "SMTP_HOST", "SMTP_USER", "SMTP_PASS"):
        os.environ[key] = ""
    from database import SessionLocal, engine
    import models
    from security import hash_password, auth_rate_limiter
    from main import app
    from fastapi.testclient import TestClient

    print("PASS: Backend modules imported", flush=True)
    tag = secrets.token_hex(6)
    password = "Aa9!" + secrets.token_urlsafe(24)
    accounts = {}
    now = datetime.utcnow()
    print("PASS: Synthetic test credentials generated", flush=True)
    with SessionLocal() as db:
        employee = db.query(models.Employee).filter_by(employee_id="STAGING-001").one()
        print("PASS: Synthetic employee loaded", flush=True)
        prerequisite = db.query(models.OnboardingTask).filter_by(title="Synthetic prerequisite").one()
        dependent = db.query(models.OnboardingTask).filter_by(title="Synthetic dependent").one()
        ids = (prerequisite.id, dependent.id)
        print("PASS: Synthetic onboarding tasks loaded", flush=True)
        old_action = db.query(models.PeopleFrictionAction).filter_by(finding_id=f"onboarding_task:{ids[0]}").one()
        check(old_action.notes == "Synthetic existing action", "Previous synthetic action preserved")
        for role in ("hr", "admin", "manager", "employee"):
            email = f"staging-{role}-{tag}@example.com"
            salt = secrets.token_bytes(16)
            db.add(models.User(email=email, role=role, is_active=True,
                password_hash=hash_password(password, salt),
                password_salt=base64.urlsafe_b64encode(salt).decode("ascii")))
            accounts[role] = email
        goal = models.PerformanceGoal(employee_id=employee.id, title=f"Staging integration {tag}",
            progress=10, status="In Progress", due_date=now-timedelta(days=10),
            created_at=now-timedelta(days=60), updated_at=now-timedelta(days=40))
        db.add(goal)
        db.flush()
        finding_id = f"performance_goal:{goal.id}"
        db.commit()

    print("PASS: Synthetic integration records committed", flush=True)
    auth_rate_limiter.reset()
    clients = {}
    try:
        with TestClient(app, base_url="https://testserver") as anonymous:
            check(anonymous.get("/health").status_code == 200, "Health endpoint")
            check(anonymous.get("/people-friction").status_code == 401, "Anonymous access denied")
        for role, email in accounts.items():
            client = TestClient(app, base_url="https://testserver")
            clients[role] = client
            result = client.post("/auth/login", json={"email":email,"password":password})
            check(result.status_code == 200, f"{role} login")
            client.headers["Authorization"] = "Bearer " + result.json()["access_token"]
            check(client.get("/auth/me").json()["role"] == role, f"{role} identity")

        hr, admin, manager, employee_client = (clients[k] for k in ("hr","admin","manager","employee"))
        radar = hr.get("/people-friction")
        check(radar.status_code == 200, "Authenticated Friction Radar")
        finding = next((f for f in radar.json()["findings"] if f["id"] == finding_id), None)
        check(finding is not None, "Synthetic overdue goal detected")
        priority = finding["priority"]
        check(0 <= priority["score"] <= 100 and 0 <= priority["evidence_coverage"] <= 100
              and len(priority["factors"]) == 5, "Weighted priority and evidence coverage")
        check(hr.get(f"/people-friction/dependencies/{ids[0]}").status_code == 200, "Dependency retrieval")
        check(hr.put("/people-friction/dependencies", json={"prerequisite_id":ids[0],"dependent_id":ids[1]}).status_code == 200, "Existing dependency confirmation")
        check(hr.put("/people-friction/dependencies", json={"prerequisite_id":ids[1],"dependent_id":ids[0]}).status_code == 409, "Circular dependency rejected")
        check(hr.put(f"/people-friction/actions/{finding_id}",json={"status":"in_progress","owner":accounts["hr"],"notes":"Synthetic integration follow-up"}).status_code == 200, "Action assignment")
        current = hr.get("/people-friction").json()
        check(any(f["id"] == finding_id and f["action"]["status"] == "in_progress" for f in current["findings"]), "Action persistence")
        report = {"title":f"Staging report {tag}","department":"Operations","severity":"High","summary":"Synthetic integration test"}
        created = hr.post("/v2/friction-radar",json=report)
        check(created.status_code == 201, "Manual report creation")
        mid = created.json()["id"]
        check(hr.patch(f"/v2/friction-radar/{mid}/transition",json={"status":"Investigating"}).status_code == 200, "Manual report transition")
        workspace = hr.get("/people-friction/workspace")
        check(workspace.status_code == 200 and any(r["id"] == mid and r["native_status"] == "Investigating" for r in workspace.json()["manual"]), "Unified workspace")
        centre = hr.get("/people-friction/action-centre")
        check(centre.status_code == 200 and any(r["id"] == finding_id for r in centre.json()["actions"]), "Action Centre integration")
        check(hr.get("/people-friction/impact").status_code == 200, "Business Impact endpoint")
        check(admin.get("/metrics/performance").status_code == 200 and hr.get("/metrics/performance").status_code == 403, "Administrator-only metrics")
        check(employee_client.get("/people-friction").status_code == 403, "Employee access denied")
        check(employee_client.post("/v2/friction-radar",json=report).status_code == 403, "Employee manual-report write denied")
        scoped = manager.get("/people-friction")
        check(scoped.status_code == 200 and not scoped.json()["findings"], "Unlinked manager receives no findings")
        check(manager.put(f"/people-friction/actions/{finding_id}",json={"status":"resolved"}).status_code == 403, "Manager cannot alter unrelated action")
        check(hr.post("/auth/logout").status_code == 200 and hr.get("/auth/me").status_code == 401, "Logout revokes token")
    finally:
        for client in clients.values():
            try:
                client.post("/auth/logout")
            except Exception:
                pass
            client.close()
        engine.dispose()
    print("PASS: Neon staging API integration complete.", flush=True)


def safe_error_lines(exc):
    # Only static frame metadata; never source lines, locals, exception text,
    # full paths, environment variables, SQL values or connection URLs.
    yield f"FAIL: staging integration stopped ({type(exc).__name__})"
    for frame in traceback.extract_tb(exc.__traceback__)[-10:]:
        yield f"  {Path(frame.filename).name}:{frame.lineno} in {frame.name}"


if __name__ == "__main__":
    try:
        run(os.getenv("HUMAVELIOS_STAGING_DATABASE_URL") or getpass("Direct Neon STAGING database URL (hidden): "))
    except Exception as exc:
        # Do not print URL, response bodies, or driver errors.
        for line in safe_error_lines(exc):
            print(line, file=sys.stderr)
        sys.exit(1)
