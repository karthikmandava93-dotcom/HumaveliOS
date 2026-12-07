import os
import tempfile
from pathlib import Path
import sys

_TMP_DB = Path(tempfile.gettempdir()) / "humavelios_phase1b_test.db"
if _TMP_DB.exists():
    _TMP_DB.unlink()

os.environ["DATABASE_URL"] = f"sqlite:///{_TMP_DB.as_posix()}"
os.environ["PEOPLEOS_ADMIN_EMAIL"] = "admin@humavelios.cv"
os.environ["PEOPLEOS_ADMIN_PASSWORD"] = "Adm1n#StrongPass2026"

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402
from database import SessionLocal  # noqa: E402
from main import app  # noqa: E402
from models import Employee, EmployeeChangeEvent, User  # noqa: E402
from rbac_engine import record_employee_visible_change  # noqa: E402
from security import auth_rate_limiter  # noqa: E402


def setup_function():
    auth_rate_limiter.reset()


def login_portal(identifier: str, password: str, portal: str):
    c = TestClient(app)
    r = c.post("/auth/login", json={"identifier": identifier, "password": password, "portal": portal})
    return c, r


def test_1b_01_portal_role_isolation_and_generic_mismatch():
    admin_c, r = login_portal("admin@humavelios.cv", "Adm1n#StrongPass2026", "admin")
    assert r.status_code == 200
    assert r.json()["user"]["portal_home"] == "/portal/admin"

    # Admin cannot sign into /login/employee portal; generic error returned
    _, wrong_r = login_portal("admin@humavelios.cv", "Adm1n#StrongPass2026", "employee")
    assert wrong_r.status_code == 401
    assert wrong_r.json()["detail"] == "Invalid credentials"

    # Create Employee A & Employee B linked to profiles
    e_a = admin_c.post(
        "/employees",
        json={
            "employee_id": "EMP-201",
            "full_name": "Aarav Deshmukh",
            "email": "aarav.d@humavelios.cv",
            "department": "Engineering",
            "designation": "Backend Engineer",
            "employment_type": "Full-Time",
            "date_of_joining": "2026-02-01",
            "status": "Active",
            "location": "Pune",
            "performance_score": 91,
        },
    )
    assert e_a.status_code == 201
    emp_a_pk = e_a.json()["id"]

    e_b = admin_c.post(
        "/employees",
        json={
            "employee_id": "EMP-202",
            "full_name": "Meera Nair",
            "email": "meera.n@humavelios.cv",
            "department": "Product",
            "designation": "Product Analyst",
            "employment_type": "Full-Time",
            "date_of_joining": "2026-02-10",
            "status": "Active",
            "location": "Mumbai",
            "performance_score": 85,
        },
    )
    assert e_b.status_code == 201
    emp_b_pk = e_b.json()["id"]

    for email, role, emp_pk in [
        ("hr.lead@humavelios.cv", "hr", None),
        ("aarav.d@humavelios.cv", "employee", emp_a_pk),
        ("meera.n@humavelios.cv", "employee", emp_b_pk),
    ]:
        ur = admin_c.post(
            "/users",
            json={"email": email, "password": "Str0ng#PortalPass2026", "role": role, "employee_id": emp_pk},
        )
        assert ur.status_code == 201, ur.text

    # Employee cannot sign into /admin or /hr portals
    assert login_portal("EMP-201", "Str0ng#PortalPass2026", "admin")[1].status_code == 401
    assert login_portal("EMP-201", "Str0ng#PortalPass2026", "hr")[1].status_code == 401


def test_1b_02_idor_prevention_and_employee_visible_update_feed():
    admin_c, _ = login_portal("admin@humavelios.cv", "Adm1n#StrongPass2026", "admin")
    hr_c, hr_r = login_portal("hr.lead@humavelios.cv", "Str0ng#PortalPass2026", "hr")
    assert hr_r.status_code == 200
    emp_a_c, ea_r = login_portal("EMP-201", "Str0ng#PortalPass2026", "employee")
    assert ea_r.status_code == 200

    # Employee A views own portal summary: sees own profile, performance_score stripped (None)
    own_sum = emp_a_c.get("/portal/employee/summary")
    assert own_sum.status_code == 200
    assert own_sum.json()["profile"]["employee_id"] == "EMP-201"
    assert own_sum.json()["profile"]["performance_score"] is None

    # HR updates Employee A location (employee_visible=True) and internal exit_notes (not visible)
    with SessionLocal() as db:
        emp_a_db = db.query(Employee).filter(Employee.employee_id == "EMP-201").first()
        hr_user = db.query(User).filter(User.email == "hr.lead@humavelios.cv").first()
        record_employee_visible_change(
            db,
            employee_id=emp_a_db.id,
            changed_by_user_id=hr_user.id,
            actor_role="hr",
            field_key="location",
            old_value="Pune",
            new_value="Bengaluru",
        )
        record_employee_visible_change(
            db,
            employee_id=emp_a_db.id,
            changed_by_user_id=hr_user.id,
            actor_role="hr",
            field_key="exit_notes",
            old_value=None,
            new_value="Confidential internal note",
        )
        db.commit()

    updated_sum = emp_a_c.get("/portal/employee/summary").json()
    visible_events = updated_sum["updates_to_my_record"]
    assert len(visible_events) >= 1
    assert all(ev["field_key"] != "exit_notes" for ev in visible_events)
    ev_id = visible_events[0]["id"]
    assert visible_events[0]["new_value"] == "Bengaluru"

    # Verify DB contains the event and Employee A can acknowledge it
    with SessionLocal() as db:
        assert db.query(EmployeeChangeEvent).filter(EmployeeChangeEvent.id == ev_id).count() == 1

    ack = emp_a_c.post(f"/portal/employee/feed/{ev_id}/acknowledge")
    assert ack.status_code == 200
    assert ack.json()["acknowledged_at"] is not None

    # Submit correction request & HR approves it
    cr_resp = emp_a_c.post(
        "/portal/employee/correction-requests",
        json={"field_key": "location", "proposed_value": "Hyderabad", "reason": "Relocated to Hyderabad hub"},
    )
    assert cr_resp.status_code == 201
    cr_id = cr_resp.json()["id"]

    hr_list = hr_c.get("/hr/correction-requests")
    assert hr_list.status_code == 200
    assert any(item["id"] == cr_id for item in hr_list.json())

    decide = hr_c.patch(
        f"/hr/correction-requests/{cr_id}",
        json={"status": "Accepted", "decision_note": "Verified relocation"},
    )
    assert decide.status_code == 200
    assert decide.json()["status"] == "Accepted"

    # Admin separation: Admin cannot access /employees or /candidates HR records
    assert admin_c.get("/employees").status_code == 403
    assert admin_c.get("/candidates").status_code == 403
    assert admin_c.get("/rbac/matrix").status_code == 200
