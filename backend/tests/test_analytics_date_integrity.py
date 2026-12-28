"""Synthetic regression for actual join, completed exit and verifiable tenure boundaries."""
import base64
import os
import sys
from datetime import datetime, date, timedelta
from pathlib import Path


def test_analytics_date_integrity(tmp_path):
    os.environ["DATABASE_URL"] = "sqlite:///" + (tmp_path / "analytics_dates.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL", "PEOPLEOS_ADMIN_PASSWORD", "PEOPLEOS_MFA_TOTP_SECRET"):
        os.environ.pop(key, None)
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from main import app, hash_password
    from database import SessionLocal
    from models import Employee, EmployeeLifecycle, User
    from fastapi.testclient import TestClient

    salt = b"synthetic-analytics"
    password = "Synthetic!Analytics9"
    now = datetime.combine(date.today(), datetime.min.time())
    with SessionLocal() as db:
        db.add(User(email="synthetic-analytics@example.com", role="hr", is_active=True,
                    password_hash=hash_password(password, salt),
                    password_salt=base64.urlsafe_b64encode(salt).decode()))
        for index, (relative, active, exit_relative) in enumerate([
                (-60, True, None), (1, True, None), (-120, False, -30),
                (-180, False, None), (-210, False, 1)]):
            employee = Employee(employee_id=f"AN-{index}", full_name=f"Synthetic employee {index}",
                                email=f"synthetic-analytics-{index}@example.com",
                                department="Test", designation="Analyst", employment_type="Full-Time",
                                date_of_joining=now+timedelta(days=relative),
                                status="Active" if active else "Inactive", is_active=active)
            db.add(employee)
            db.flush()
            if exit_relative is not None:
                db.add(EmployeeLifecycle(employee_id=employee.id,lifecycle_status="Exited",
                                         exit_date=now+timedelta(days=exit_relative)))
        db.commit()
    with TestClient(app) as client:
        assert client.post("/auth/login",json={"email":"synthetic-analytics@example.com","password":password}).status_code == 200
        response = client.get("/analytics/summary")
        assert response.status_code == 200, response.text
        report = response.json()
    assert report["total_employees"] == 5
    assert report["future_joiners"] == 1
    assert report["active_employees"] == 2
    assert report["planning_active_headcount"] == 1
    assert report["planning_active_exclusions"] == 1
    assert report["recent_joiners_90_days"] == 1
    assert sum(row["count"] for row in report["monthly_hiring_trend"]) == 4
    assert report["tenure_sample_count"] == 2
    assert report["tenure_excluded_count"] == 3
    assert report["average_tenure_months"] == round((60+90)/2/30.44, 1)
    assert sum(report["tenure_distribution"].values()) == 2
    assert report["lifecycle"]["recorded_exits"] == 1
    assert report["lifecycle"]["future_exit_records"] == 1
    assert sum(row["count"] for row in report["lifecycle"]["monthly_exits"]) == 1
