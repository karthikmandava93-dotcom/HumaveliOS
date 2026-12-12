"""Local synthetic demo only. Never point this at an existing database."""
import os
import sys
import secrets
from pathlib import Path
from datetime import datetime, timedelta

def seed(path):
    path = Path(path).resolve()
    if path.exists() or path.suffix != ".db":
        raise SystemExit("Choose a NEW .db file. Existing databases are never modified.")
    os.environ["DATABASE_URL"] = "sqlite:///" + path.as_posix()
    password = "Demo!" + secrets.token_urlsafe(18) + "9aA"
    os.environ["PEOPLEOS_ADMIN_EMAIL"] = "admin@example.com"
    os.environ["PEOPLEOS_ADMIN_PASSWORD"] = password
    os.environ.pop("PEOPLEOS_MFA_TOTP_SECRET", None)
    from main import app
    from fastapi.testclient import TestClient
    from database import SessionLocal
    from models import Employee, OnboardingPlan, OnboardingTask, Candidate, PerformanceGoal, FrictionTaskDependency
    client = TestClient(app)
    login = client.post("/auth/login", json={"email":"admin@example.com","password":password})
    login.raise_for_status()
    admin = login.json()["access_token"]
    client.post("/users", headers={"Authorization":"Bearer "+admin}, json={"email":"hr@example.com","password":password,"role":"hr"}).raise_for_status()
    now = datetime.utcnow()
    with SessionLocal() as db:
        employee = Employee(employee_id="DEMO-001", full_name="Demo Employee A", email="employee-a@example.com", department="Operations", designation="Demo Analyst", employment_type="Full-Time", date_of_joining=now-timedelta(days=60), status="Active", is_active=True)
        db.add(employee); db.flush()
        plan = OnboardingPlan(employee_id=employee.id, role_title="Demo Analyst", department="Operations", target_date_30=now-timedelta(days=15))
        db.add(plan); db.flush()
        first = OnboardingTask(plan_id=plan.id, phase="day_30", title="Synthetic workstation provisioning", due_day=30, is_completed=False)
        second = OnboardingTask(plan_id=plan.id, phase="day_60", title="Synthetic tools training", due_day=60, is_completed=False)
        db.add_all([first,second]); db.flush()
        db.add(FrictionTaskDependency(prerequisite_id=first.id, dependent_id=second.id))
        db.add(Candidate(candidate_id="DEMO-C001",full_name="Demo Candidate A",email="candidate-a@example.com",role="Demo Designer",department="Design",source="Synthetic",stage="Interview",applied_date=now-timedelta(days=40),created_at=now-timedelta(days=40),updated_at=now-timedelta(days=35)))
        db.add(PerformanceGoal(employee_id=employee.id,title="Synthetic process documentation",progress=20,status="In Progress",due_date=now-timedelta(days=20),created_at=now-timedelta(days=50),updated_at=now-timedelta(days=40)))
        db.commit()
    print("Synthetic demo database:",path)
    print("Local-only HR login: hr@example.com")
    print("Generated demo password:",password)
    print("Set DATABASE_URL to sqlite:///"+path.as_posix()+" before starting backend.")

if __name__ == "__main__":
    if len(sys.argv)!=2:
        raise SystemExit("Usage: python demo_seed.py NEW_DEMO.db")
    seed(sys.argv[1])
