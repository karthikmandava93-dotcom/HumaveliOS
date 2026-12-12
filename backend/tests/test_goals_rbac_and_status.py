import json
import os
import sys
import tempfile
from pathlib import Path

_TMP_DB = Path(tempfile.gettempdir()) / "humavelios_goals_rbac_test.db"
if _TMP_DB.exists():
    _TMP_DB.unlink()

os.environ["DATABASE_URL"] = f"sqlite:///{_TMP_DB.as_posix()}"
os.environ["PEOPLEOS_ADMIN_EMAIL"] = "admin@humavelios.cv"
os.environ["PEOPLEOS_ADMIN_PASSWORD"] = "Adm1n#StrongPass2026"
os.environ["PEOPLEOS_JWT_SECRET"] = "test-secret-for-goals-rbac-suite"

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402
from database import SessionLocal  # noqa: E402
from main import app  # noqa: E402
from models import AuditLog  # noqa: E402


def login_token(client: TestClient, email: str, password: str) -> str:
    resp = client.post("/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


def auth_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def setup_users_and_goals(prefix: str):
    client = TestClient(app)
    admin_token = login_token(client, "admin@humavelios.cv", "Adm1n#StrongPass2026")

    # Create HR account
    hr_resp = client.post(
        "/users",
        headers=auth_headers(admin_token),
        json={"email": f"hr.{prefix}@humavelios.cv", "password": "Str0ng#HrPass2026", "role": "hr"},
    )
    assert hr_resp.status_code in (200, 201), hr_resp.text
    hr_token = login_token(client, f"hr.{prefix}@humavelios.cv", "Str0ng#HrPass2026")

    # Create two employees
    emp1_resp = client.post(
        "/employees",
        headers=auth_headers(hr_token),
        json={
            "employee_id": f"EMP-{prefix}-1",
            "full_name": "Aarav Mehta",
            "email": f"aarav.{prefix}@humavelios.cv",
            "department": "Engineering",
            "designation": "Backend Engineer",
            "employment_type": "Full-Time",
            "date_of_joining": "2026-01-10",
            "status": "Active",
        },
    )
    assert emp1_resp.status_code in (200, 201), emp1_resp.text
    emp1_id = emp1_resp.json()["id"]

    emp2_resp = client.post(
        "/employees",
        headers=auth_headers(hr_token),
        json={
            "employee_id": f"EMP-{prefix}-2",
            "full_name": "Neha Kapoor",
            "email": f"neha.{prefix}@humavelios.cv",
            "department": "Product",
            "designation": "Product Manager",
            "employment_type": "Full-Time",
            "date_of_joining": "2026-02-01",
            "status": "Active",
        },
    )
    assert emp2_resp.status_code in (200, 201), emp2_resp.text
    emp2_id = emp2_resp.json()["id"]

    # Create linked employee user accounts
    u1_resp = client.post(
        "/users",
        headers=auth_headers(admin_token),
        json={
            "email": f"aarav.{prefix}@humavelios.cv",
            "password": "Str0ng#EmpPass2026",
            "role": "employee",
            "employee_id": emp1_id,
        },
    )
    assert u1_resp.status_code in (200, 201), u1_resp.text

    u2_resp = client.post(
        "/users",
        headers=auth_headers(admin_token),
        json={
            "email": f"neha.{prefix}@humavelios.cv",
            "password": "Str0ng#EmpPass2026",
            "role": "employee",
            "employee_id": emp2_id,
        },
    )
    assert u2_resp.status_code in (200, 201), u2_resp.text

    emp1_token = login_token(client, f"aarav.{prefix}@humavelios.cv", "Str0ng#EmpPass2026")
    emp2_token = login_token(client, f"neha.{prefix}@humavelios.cv", "Str0ng#EmpPass2026")

    # HR creates one goal for each employee
    g1_resp = client.post(
        "/goals",
        headers=auth_headers(hr_token),
        json={
            "employee_id": emp1_id,
            "title": "Ship API Rate Limiter",
            "description": "Implement token bucket limits for public endpoints.",
            "category": "Delivery",
            "cycle": "2026",
            "due_date": "2026-12-30",
            "progress": 25,
            "status": "In Progress",
            "priority": "High",
        },
    )
    assert g1_resp.status_code == 201, g1_resp.text
    g1_id = g1_resp.json()["id"]

    g2_resp = client.post(
        "/goals",
        headers=auth_headers(hr_token),
        json={
            "employee_id": emp2_id,
            "title": "Launch Q1 Onboarding Roadmap",
            "description": "Finalize customer onboarding milestones.",
            "category": "Strategy",
            "cycle": "2026",
            "due_date": "2026-12-20",
            "progress": 0,
            "status": "Not Started",
            "priority": "Medium",
        },
    )
    assert g2_resp.status_code == 201, g2_resp.text
    g2_id = g2_resp.json()["id"]

    return {
        "client": client,
        "admin_token": admin_token,
        "hr_token": hr_token,
        "emp1_id": emp1_id,
        "emp2_id": emp2_id,
        "emp1_token": emp1_token,
        "emp2_token": emp2_token,
        "g1_id": g1_id,
        "g2_id": g2_id,
    }


def test_employee_goal_viewing_and_strict_isolation_and_hr_status_management():
    ctx = setup_users_and_goals("t1")
    client = ctx["client"]
    hr_token = ctx["hr_token"]
    emp1_token = ctx["emp1_token"]
    emp2_token = ctx["emp2_token"]
    emp1_id = ctx["emp1_id"]
    emp2_id = ctx["emp2_id"]
    g1_id = ctx["g1_id"]
    g2_id = ctx["g2_id"]

    # 1. Unauthenticated requests are rejected
    assert client.get("/goals").status_code == 401
    assert client.patch(f"/goals/{g1_id}/status", json={"status": "Completed"}).status_code == 401

    # 2. Employee 1 can view only their own assigned goals (even if spoofing employee_id query param)
    emp1_goals = client.get(f"/goals?employee_id={emp2_id}", headers=auth_headers(emp1_token))
    assert emp1_goals.status_code == 200
    emp1_list = emp1_goals.json()
    assert len(emp1_list) == 1
    assert emp1_list[0]["id"] == g1_id
    assert emp1_list[0]["employee_id"] == emp1_id
    assert emp1_list[0]["description"] == "Implement token bucket limits for public endpoints."

    emp1_detail = client.get(f"/goals/{g1_id}", headers=auth_headers(emp1_token))
    assert emp1_detail.status_code == 200
    assert emp1_detail.json()["title"] == "Ship API Rate Limiter"

    # 3. Employee 1 cannot view Employee 2's goal by ID
    forbidden_detail = client.get(f"/goals/{g2_id}", headers=auth_headers(emp1_token))
    assert forbidden_detail.status_code == 403

    # 4. Employee cannot create, update, change status, or delete goals
    assert (
        client.post(
            "/goals",
            headers=auth_headers(emp1_token),
            json={"employee_id": emp1_id, "title": "Self-created goal"},
        ).status_code
        == 403
    )
    assert (
        client.put(
            f"/goals/{g1_id}",
            headers=auth_headers(emp1_token),
            json={"progress": 90, "status": "Completed"},
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/goals/{g1_id}/status",
            headers=auth_headers(emp1_token),
            json={"status": "Completed"},
        ).status_code
        == 403
    )
    assert client.delete(f"/goals/{g1_id}", headers=auth_headers(emp1_token)).status_code == 403
    assert client.get(f"/goals/{g1_id}/history", headers=auth_headers(emp1_token)).status_code == 403

    # 5. HR can view employee goals filtered by employee_id
    hr_emp1_goals = client.get(f"/goals?employee_id={emp1_id}", headers=auth_headers(hr_token))
    assert hr_emp1_goals.status_code == 200
    assert [g["id"] for g in hr_emp1_goals.json()] == [g1_id]

    # 6. HR cannot set an arbitrary/invalid goal status, and missing goal returns 404
    bad_status = client.patch(
        f"/goals/{g1_id}/status",
        headers=auth_headers(hr_token),
        json={"status": "ArbitraryStatus"},
    )
    assert bad_status.status_code == 400
    assert (
        client.patch(
            "/goals/999999/status",
            headers=auth_headers(hr_token),
            json={"status": "Under Review"},
        ).status_code
        == 404
    )

    # 7. HR updates goal status to Under Review -> persisted, audited, and visible to employee
    review_resp = client.patch(
        f"/goals/{g1_id}/status",
        headers=auth_headers(hr_token),
        json={"status": "Under Review"},
    )
    assert review_resp.status_code == 200, review_resp.text
    assert review_resp.json()["status"] == "Under Review"

    # Employee sees updated status immediately on fetch
    emp1_after_review = client.get("/goals", headers=auth_headers(emp1_token)).json()
    assert emp1_after_review[0]["status"] == "Under Review"

    summary_after_review = client.get("/goals/summary", headers=auth_headers(emp1_token)).json()
    assert summary_after_review["under_review_goals"] == 1
    assert summary_after_review["total_goals"] == 1

    # HR updates goal status to Completed (progress syncs to 100%)
    complete_resp = client.patch(
        f"/goals/{g1_id}/status",
        headers=auth_headers(hr_token),
        json={"status": "Completed"},
    )
    assert complete_resp.status_code == 200
    assert complete_resp.json()["status"] == "Completed"
    assert complete_resp.json()["progress"] == 100

    # AuditLog recorded previous -> new status, HR actor, and timestamp
    history_resp = client.get(f"/goals/{g1_id}/history", headers=auth_headers(hr_token))
    assert history_resp.status_code == 200
    history_items = history_resp.json()
    status_events = [h for h in history_items if h["action"] == "GOAL_STATUS_UPDATED"]
    assert len(status_events) == 2
    latest_details = json.loads(status_events[0]["details"])
    assert latest_details["previous_status"] == "Under Review"
    assert latest_details["new_status"] == "Completed"
    assert latest_details["updated_by"] == "hr.t1@humavelios.cv"

    with SessionLocal() as db:
        db_audit = (
            db.query(AuditLog)
            .filter(AuditLog.action == "GOAL_STATUS_UPDATED", AuditLog.target_id == str(g1_id))
            .count()
        )
        assert db_audit == 2

    # 8. Existing HR goal management (update + delete) remains intact
    put_resp = client.put(
        f"/goals/{g2_id}",
        headers=auth_headers(hr_token),
        json={"status": "On Hold", "progress": 10},
    )
    assert put_resp.status_code == 200
    assert put_resp.json()["status"] == "On Hold"

    # Employee 2 sees On Hold status
    emp2_goals = client.get("/goals", headers=auth_headers(emp2_token)).json()
    assert emp2_goals[0]["status"] == "On Hold"

    # HR can still delete a goal
    del_resp = client.delete(f"/goals/{g2_id}", headers=auth_headers(hr_token))
    assert del_resp.status_code == 200


def test_manager_goal_management_preserved_and_status_endpoint_restricted():
    ctx = setup_users_and_goals("t2")
    client = ctx["client"]
    admin_token = ctx["admin_token"]
    hr_token = ctx["hr_token"]
    emp1_id = ctx["emp1_id"]
    g1_id = ctx["g1_id"]

    # Create a manager employee + manager user
    mgr_emp = client.post(
        "/employees",
        headers=auth_headers(hr_token),
        json={
            "employee_id": "EMP-MGR1",
            "full_name": "Rohan Manager",
            "email": "rohan.mgr@humavelios.cv",
            "department": "Engineering",
            "designation": "Engineering Manager",
            "employment_type": "Full-Time",
            "date_of_joining": "2025-05-01",
            "status": "Active",
        },
    )
    assert mgr_emp.status_code in (200, 201), mgr_emp.text

    # Assign emp1's manager to Rohan Manager
    emp1_update = client.put(
        f"/employees/{emp1_id}",
        headers=auth_headers(hr_token),
        json={
            "employee_id": "EMP-t2-1",
            "full_name": "Aarav Mehta",
            "email": "aarav.t2@humavelios.cv",
            "department": "Engineering",
            "designation": "Backend Engineer",
            "employment_type": "Full-Time",
            "date_of_joining": "2026-01-10",
            "status": "Active",
            "manager": "Rohan Manager",
        },
    )
    assert emp1_update.status_code == 200, emp1_update.text

    mgr_user = client.post(
        "/users",
        headers=auth_headers(admin_token),
        json={
            "email": "rohan.mgr@humavelios.cv",
            "password": "Str0ng#MgrPass2026",
            "role": "manager",
        },
    )
    assert mgr_user.status_code in (200, 201), mgr_user.text
    mgr_token = login_token(client, "rohan.mgr@humavelios.cv", "Str0ng#MgrPass2026")

    # Manager can view direct report goals and update via PUT /goals/{id}
    mgr_list = client.get(f"/goals?employee_id={emp1_id}", headers=auth_headers(mgr_token))
    assert mgr_list.status_code == 200
    assert any(g["id"] == g1_id for g in mgr_list.json())

    mgr_put = client.put(
        f"/goals/{g1_id}",
        headers=auth_headers(mgr_token),
        json={"progress": 60, "status": "In Progress"},
    )
    assert mgr_put.status_code == 200
    assert mgr_put.json()["progress"] == 60

    # Dedicated HR/Admin status endpoint remains restricted from managers & employees
    mgr_patch_status = client.patch(
        f"/goals/{g1_id}/status",
        headers=auth_headers(mgr_token),
        json={"status": "Under Review"},
    )
    assert mgr_patch_status.status_code == 403

    # Admin can update status via PATCH /goals/{id}/status
    adm_patch = client.patch(
        f"/goals/{g1_id}/status",
        headers=auth_headers(admin_token),
        json={"status": "Under Review"},
    )
    assert adm_patch.status_code == 200
    assert adm_patch.json()["status"] == "Under Review"


def test_health_and_readiness_endpoints():
    client = TestClient(app)
    health_resp = client.get("/health")
    assert health_resp.status_code == 200
    assert health_resp.json()["status"] == "healthy"

    ready_resp = client.get("/health/ready")
    assert ready_resp.status_code == 200
    assert ready_resp.json()["status"] == "ready"
    assert ready_resp.json()["database"] == "connected"

