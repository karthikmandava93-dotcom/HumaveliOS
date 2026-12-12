import base64
from datetime import datetime, timedelta
import os
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace

_TMP_DB = Path(tempfile.gettempdir()) / "humavelios_perf_opt_test.db"
if _TMP_DB.exists():
    _TMP_DB.unlink()

os.environ["DATABASE_URL"] = f"sqlite:///{_TMP_DB.as_posix()}"
os.environ["PEOPLEOS_ADMIN_EMAIL"] = "admin@humavelios.cv"
os.environ["PEOPLEOS_ADMIN_PASSWORD"] = "Adm1n#StrongPass2026"
os.environ["PEOPLEOS_JWT_SECRET"] = "perf-opt-test-secret"

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi import HTTPException  # noqa: E402
from sqlalchemy import event, text  # noqa: E402
from database import SessionLocal, engine  # noqa: E402
import main  # noqa: E402
import models  # noqa: E402
import perf_cache  # noqa: E402


def _req(user_id: int, email: str, role: str, path: str = "/"):
    return SimpleNamespace(
        state=SimpleNamespace(user={"sub": str(user_id), "email": email, "role": role}),
        url=SimpleNamespace(path=path),
        method="GET",
        headers={},
        client=SimpleNamespace(host="127.0.0.1"),
    )


def _count_queries(fn):
    queries = []

    def _before(_conn, _cursor, stmt, _params, _ctx, _exec):
        queries.append(stmt)

    event.listen(engine, "before_cursor_execute", _before)
    try:
        with SessionLocal() as db:
            result = fn(db)
    finally:
        event.remove(engine, "before_cursor_execute", _before)
    return len(queries), result


def test_performance_indexes_created():
    with engine.connect() as conn:
        rows = conn.execute(
            text("SELECT name FROM sqlite_master WHERE type='index'")
        ).fetchall()
    index_names = {r[0] for r in rows}
    expected = {
        "ix_employees_status_dept",
        "ix_employees_active_id",
        "ix_employees_manager",
        "ix_candidates_stage_updated",
        "ix_goals_emp_status_cycle",
        "ix_goals_created_id",
        "ix_onboarding_plans_status_created",
        "ix_onboarding_tasks_plan_completed_due",
        "ix_audit_logs_module_action_created",
    }
    missing = expected - index_names
    assert not missing, f"Missing indexes: {missing}"


def test_n_plus_one_eliminated_and_cache_coherence():
    now = datetime.utcnow()
    salt = base64.urlsafe_b64encode(b"0123456789abcdef").decode("ascii")
    pw_hash = main.hash_password("Test#Pass2026", b"0123456789abcdef")

    with SessionLocal() as db:
        admin = db.query(models.User).filter(models.User.email == "admin@humavelios.cv").first()
        hr = models.User(email="hr.perf@humavelios.cv", password_hash=pw_hash, password_salt=salt, role="hr", is_active=True)
        mgr = models.User(email="mgr.perf@humavelios.cv", password_hash=pw_hash, password_salt=salt, role="manager", is_active=True)
        db.add_all([hr, mgr])
        db.flush()

        mgr_emp = models.Employee(
            employee_id="EMP-PMGR",
            full_name="Perf Manager",
            email="mgr.perf@humavelios.cv",
            department="Engineering",
            designation="Engineering Manager",
            employment_type="Full-Time",
            date_of_joining=now - timedelta(days=300),
            status="Active",
            is_active=True,
        )
        db.add(mgr_emp)
        db.flush()
        db.add(models.UserEmployeeLink(user_id=mgr.id, employee_id=mgr_emp.id))

        emps = []
        extra_users = []
        for i in range(40):
            emps.append(
                models.Employee(
                    employee_id=f"EMP-P-{i:03d}",
                    full_name=f"Perf Emp {i}",
                    email=f"perf.emp.{i}@humavelios.cv",
                    department="Engineering",
                    designation="Engineer",
                    employment_type="Full-Time",
                    date_of_joining=now - timedelta(days=120),
                    status="Active",
                    manager="Perf Manager" if i < 10 else "Other Manager",
                    is_active=True,
                )
            )
            extra_users.append(
                models.User(
                    email=f"perf.user.{i}@humavelios.cv",
                    password_hash=pw_hash,
                    password_salt=salt,
                    role="employee",
                    is_active=True,
                )
            )
        db.add_all(emps)
        db.add_all(extra_users)
        db.flush()

        for i in range(40):
            db.add(models.UserEmployeeLink(user_id=extra_users[i].id, employee_id=emps[i].id))

        plans = []
        for i in range(40):
            plans.append(
                models.OnboardingPlan(
                    employee_id=emps[i].id,
                    role_title="Engineer",
                    department="Engineering",
                    target_date_30=now - timedelta(days=5),
                    status="In Progress",
                    progress=50,
                )
            )
        db.add_all(plans)
        db.flush()

        tasks = []
        for p in plans:
            for j in range(5):
                tasks.append(
                    models.OnboardingTask(
                        plan_id=p.id,
                        phase="day_30",
                        title=f"Task {j}",
                        category="Technical",
                        due_day=30,
                        is_completed=(j < 2),
                    )
                )
        db.add_all(tasks)

        for i in range(15):
            db.add(
                models.PerformanceGoal(
                    employee_id=emps[i].id,
                    title=f"Goal {i}",
                    category="Delivery",
                    cycle="2026",
                    progress=20,
                    status="In Progress",
                    created_at=now - timedelta(days=40),
                    updated_at=now - timedelta(days=35),
                )
            )
        db.commit()

        admin_id = admin.id
        hr_id = hr.id
        mgr_id = mgr.id
        emp_u_id = extra_users[0].id

    admin_req = _req(admin_id, "admin@humavelios.cv", "admin")
    hr_req = _req(hr_id, "hr.perf@humavelios.cv", "hr")
    mgr_req = _req(mgr_id, "mgr.perf@humavelios.cv", "manager")
    emp_req = _req(emp_u_id, "perf.user.0@humavelios.cv", "employee")

    # 1. N+1 fixed on /onboarding and /users
    q_onb, plans_out = _count_queries(lambda db: main.get_onboarding_plans(admin_req, None, None, 0, None, db=db))
    assert len(plans_out) == 40
    assert q_onb <= 4, f"Expected <= 4 queries for /onboarding, got {q_onb}"

    q_users, users_out = _count_queries(lambda db: main.list_users(admin_req, 0, None, db=db))
    assert len(users_out) >= 42
    assert q_users <= 3, f"Expected <= 3 queries for /users, got {q_users}"

    # 2. Pagination works cleanly on employees, goals, onboarding
    with SessionLocal() as db:
        page1 = main.search_employees(admin_req, None, None, None, None, None, None, 0, 10, db=db)
        page2 = main.search_employees(admin_req, None, None, None, None, None, None, 10, 10, db=db)
        assert len(page1) == 10 and len(page2) == 10
        assert {e.id for e in page1}.isdisjoint({e.id for e in page2})

        g_page1 = main.get_goals(admin_req, None, None, None, 0, 5, db=db)
        assert len(g_page1) == 5

    # 3. Friction limit & include_owners optimization preserves exact summary
    with SessionLocal() as db:
        full_fr = main.get_people_friction(admin_req, 14, 30, None, False, True, db=db)
        slim_fr = main.get_people_friction(admin_req, 14, 30, 5, False, False, db=db)
        assert slim_fr["summary"] == full_fr["summary"]
        assert len(slim_fr["findings"]) <= 5
        assert slim_fr["available_owners"] == []

    # 4. Cache role isolation (manager sees only direct reports, never admin scope)
    with SessionLocal() as db:
        admin_goals_sum = main.get_goals_summary(admin_req, None, None, db=db)
        mgr_goals_sum = main.get_goals_summary(mgr_req, None, None, db=db)
        emp_goals_sum = main.get_goals_summary(emp_req, None, None, db=db)
        assert admin_goals_sum["total_goals"] == 15
        assert mgr_goals_sum["total_goals"] == 10
        assert emp_goals_sum["total_goals"] == 1

    # 5. Cache coherence on mutation
    with SessionLocal() as db:
        first_goal = db.query(models.PerformanceGoal).first()
        main.update_goal_status(first_goal.id, main.GoalStatusUpdate(status="Completed"), hr_req, db=db)

    with SessionLocal() as db:
        updated_sum = main.get_goals_summary(admin_req, None, None, db=db)
        assert updated_sum["completed_goals"] == 1

    # 6. Metrics endpoint strictly enforces admin RBAC
    assert main.get_performance_metrics(admin_req).status_code == 200
    try:
        main.get_performance_metrics(hr_req)
        raise AssertionError("Expected 403 for non-admin on /metrics/performance")
    except HTTPException as exc:
        assert exc.status_code == 403
