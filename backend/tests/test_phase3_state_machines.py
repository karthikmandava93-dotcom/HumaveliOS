import os
import tempfile
from pathlib import Path
import sys

_TMP_DB = Path(tempfile.gettempdir()) / "humavelios_phase3_test.db"
if _TMP_DB.exists():
    _TMP_DB.unlink()

os.environ["DATABASE_URL"] = f"sqlite:///{_TMP_DB.as_posix()}"
os.environ["PEOPLEOS_ADMIN_EMAIL"] = "admin@humavelios.cv"
os.environ["PEOPLEOS_ADMIN_PASSWORD"] = "Adm1n#StrongPass2026"

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402
from main import app  # noqa: E402
from migrate_3 import downgrade, upgrade  # noqa: E402
from security import auth_rate_limiter  # noqa: E402


def setup_function():
    auth_rate_limiter.reset()


def login_as(identifier: str, password: str):
    c = TestClient(app)
    r = c.post("/auth/login", json={"identifier": identifier, "password": password})
    return c, r


def test_3_01_employee_state_machine_and_nullable_performance_score():
    admin_c, _ = login_as("admin@humavelios.cv", "Adm1n#StrongPass2026")
    assert admin_c.post(
        "/users",
        json={"email": "hr.state@humavelios.cv", "password": "Str0ng#Phase3Pass2026", "role": "hr"},
    ).status_code == 201
    hr_c, _ = login_as("hr.state@humavelios.cv", "Str0ng#Phase3Pass2026")

    # Create employee in Onboarding with null performance_score (HV-04)
    created = hr_c.post(
        "/employees",
        json={
            "employee_id": "EMP-301",
            "full_name": "Karan Joshi",
            "email": "karan.j@humavelios.cv",
            "department": "Engineering",
            "designation": "Platform Engineer",
            "employment_type": "Full-Time",
            "date_of_joining": "2026-03-01",
            "status": "Onboarding",
            "performance_score": None,
        },
    )
    assert created.status_code == 201
    emp_pk = created.json()["id"]
    assert created.json()["performance_score"] is None

    # Valid transition: Onboarding -> Probation -> Active -> Exited
    r1 = hr_c.patch(f"/v2/employees/{emp_pk}/state", json={"status": "Probation"})
    assert r1.status_code == 200
    assert r1.json()["status"] == "Probation"
    assert r1.json()["performance_score"] is None

    r2 = hr_c.patch(f"/v2/employees/{emp_pk}/state", json={"status": "Active", "performance_score": 88})
    assert r2.status_code == 200
    assert r2.json()["performance_score"] == 88

    # Clear performance score back to null cleanly
    r_clear = hr_c.patch(
        f"/v2/employees/{emp_pk}/state",
        json={"status": "Active", "clear_performance_score": True},
    )
    assert r_clear.status_code == 200
    assert r_clear.json()["performance_score"] is None

    # Move to Exited (terminal)
    r3 = hr_c.patch(f"/v2/employees/{emp_pk}/state", json={"status": "Exited"})
    assert r3.status_code == 200

    # Invalid transition: Exited -> Active must fail with 409
    bad = hr_c.patch(f"/v2/employees/{emp_pk}/state", json={"status": "Active"})
    assert bad.status_code == 409


def test_3_02_friction_radar_state_machine_and_audit():
    hr_c, _ = login_as("hr.state@humavelios.cv", "Str0ng#Phase3Pass2026")

    sig = hr_c.post(
        "/v2/friction-radar",
        json={
            "title": "Delayed laptop provisioning in Kolhapur hub",
            "department": "IT & Ops",
            "severity": "High",
            "summary": "3 new hires waited >48h for workstation setup",
        },
    )
    assert sig.status_code == 201
    sig_id = sig.json()["id"]
    assert sig.json()["status"] == "Open"

    # Invalid jump Open -> Resolved directly must fail (409)
    invalid_jump = hr_c.patch(
        f"/v2/friction-radar/{sig_id}/transition",
        json={"status": "Resolved", "resolution_note": "Done"},
    )
    assert invalid_jump.status_code == 409

    # Valid: Open -> Investigating -> Actioned -> Resolved (requires note)
    assert hr_c.patch(
        f"/v2/friction-radar/{sig_id}/transition",
        json={"status": "Investigating"},
    ).status_code == 200

    assert hr_c.patch(
        f"/v2/friction-radar/{sig_id}/transition",
        json={"status": "Actioned"},
    ).status_code == 200

    # Resolved without note fails (422)
    missing_note = hr_c.patch(
        f"/v2/friction-radar/{sig_id}/transition",
        json={"status": "Resolved"},
    )
    assert missing_note.status_code == 422

    resolved = hr_c.patch(
        f"/v2/friction-radar/{sig_id}/transition",
        json={"status": "Resolved", "resolution_note": "Pre-provisioned 5 spare laptops"},
    )
    assert resolved.status_code == 200
    assert resolved.json()["status"] == "Resolved"

    # Terminal Resolved -> Open must fail (409)
    reopen = hr_c.patch(f"/v2/friction-radar/{sig_id}/transition", json={"status": "Open"})
    assert reopen.status_code == 409


def test_3_03_migration_003_down_and_up():
    downgrade()
    upgrade()
