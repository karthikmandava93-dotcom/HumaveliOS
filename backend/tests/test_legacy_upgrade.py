"""Rehearse the additive upgrade against the legacy schema, never a live database."""
import base64
import hashlib
import os
import sys
from datetime import datetime, timedelta
from pathlib import Path

from sqlalchemy import create_engine, inspect, select
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import legacy_schema_fixture as legacy


def test_upgrade_preserves_legacy_records_and_enables_friction(tmp_path):
    # Ignore ambient DATABASE_URL. PostgreSQL is opt-in, loopback-only and must be empty.
    url = os.getenv("HUMAVELIOS_MIGRATION_TEST_URL") or f"sqlite:///{(tmp_path / 'legacy.db').as_posix()}"
    parsed = make_url(url)
    if parsed.get_backend_name() != "sqlite":
        assert parsed.get_backend_name() == "postgresql"
        assert parsed.host in {"localhost", "127.0.0.1", "::1"}
        assert parsed.database == "humavelios_migration_test"
    else:
        assert not os.getenv("HUMAVELIOS_MIGRATION_TEST_URL"), "SQLite uses a fresh temporary file only"
    os.environ["DATABASE_URL"] = url
    os.environ["PEOPLEOS_ADMIN_EMAIL"] = "legacy-admin@example.com"
    password = "Synthetic!Legacy9Pass"
    os.environ["PEOPLEOS_ADMIN_PASSWORD"] = password
    os.environ.pop("PEOPLEOS_MFA_TOTP_SECRET", None)
    old_engine = create_engine(url)
    assert not inspect(old_engine).get_table_names(), "Migration rehearsal requires an empty database"
    legacy.Base.metadata.create_all(old_engine)
    salt = b"synthetic-salt-1"
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 310_000, dklen=32)
    now = datetime.utcnow()
    with Session(old_engine) as db:
        for role in ("admin", "hr", "employee"):
            db.add(legacy.User(email=f"legacy-{role}@example.com", role=role,
                password_hash=base64.urlsafe_b64encode(digest).decode(),
                password_salt=base64.urlsafe_b64encode(salt).decode(), is_active=True))
        employee = legacy.Employee(employee_id="LEGACY-001", full_name="Synthetic legacy employee",
            email="legacy-employee@example.com", department="Operations", designation="Analyst",
            employment_type="Full-Time", date_of_joining=now-timedelta(days=90), status="Active")
        db.add(employee)
        db.flush()
        goal = legacy.PerformanceGoal(employee_id=employee.id, title="Legacy overdue goal",
            progress=10, status="In Progress", due_date=now-timedelta(days=10),
            created_at=now-timedelta(days=60), updated_at=now-timedelta(days=40))
        db.add(goal)
        db.flush()
        finding_id = f"performance_goal:{goal.id}"
        db.add(legacy.PeopleFrictionAction(finding_id=finding_id, status="in_progress",
            owner="legacy-hr@example.com", notes="Preserve this existing action"))
        db.add(legacy.AuditLog(actor_email="legacy-hr@example.com", action="LEGACY_EVENT",
            module="Synthetic", details="Preserve existing audit"))
        db.commit()
    old_engine.dispose()

    # Existing supported additive migration runners; no downgrade or destructive reset.
    from migrate import upgrade
    from migrate_1b import upgrade as upgrade_rbac
    from migrate_3 import upgrade as upgrade_friction
    from database import Base, engine, SessionLocal
    import models
    from migrate import PHASE1_COLUMNS
    from migrate_performance import INDEXES
    from release_preflight import inspect_release_schema
    with engine.connect() as connection:
        before = inspect_release_schema(connection, Base.metadata, PHASE1_COLUMNS, INDEXES)
    assert before["status"] == "migration_required", before
    assert "users.token_version" in before["additive_columns_required"]
    assert "friction_signals" in before["new_tables_required"]
    assert {"hr_requests", "hr_request_events", "hr_request_comments", "hr_document_templates", "hr_documents", "hr_document_versions", "hr_document_events", "hr_approval_workflows", "hr_work_items", "hr_work_dependencies", "hr_work_events", "hr_offboarding_cases", "hr_offboarding_clearances", "hr_offboarding_feedback", "hr_offboarding_documents", "hr_offboarding_events"} <= set(before["new_tables_required"])
    assert before["unexpected_missing_columns"] == []
    for _ in range(2):
        upgrade()
        upgrade_rbac()
        upgrade_friction()
    from migrate_performance import upgrade as upgrade_indexes, INDEXES
    upgrade_indexes()
    upgrade_indexes()
    with engine.connect() as connection:
        after = inspect_release_schema(connection, Base.metadata, PHASE1_COLUMNS, INDEXES)
    assert after["status"] == "schema_columns_and_named_indexes_ready", after
    schema = inspect(engine)
    for name, table, columns in INDEXES:
        assert any(idx["name"] == name and tuple(idx["column_names"]) == columns
                   for idx in schema.get_indexes(table)), name
    for table in Base.metadata.sorted_tables:
        assert schema.has_table(table.name), table.name
        assert set(table.columns.keys()) <= {col["name"] for col in schema.get_columns(table.name)}, table.name

    assert schema.has_table("hr_requests") and schema.has_table("hr_request_events")
    assert {"payroll_access_grants", "payroll_periods", "payroll_events", "salary_components", "salary_structure_versions", "salary_structure_lines", "employee_compensation", "compensation_events", "payroll_runs", "payroll_entries", "payroll_entry_lines", "payroll_adjustments", "payroll_run_events", "payroll_approvals", "payroll_approval_events", "payroll_finalizations", "payroll_payslips", "payroll_payslip_publications", "payroll_payslip_events"} <= set(before["new_tables_required"])
    for table, columns in (("salary_components", {"code"}), ("salary_structure_versions", {"code","version"}), ("salary_structure_lines", {"structure_id","component_id"}), ("employee_compensation", {"employee_id","effective_from"})):
        assert any(set(c["column_names"]) == columns for c in schema.get_unique_constraints(table)), table
    assert schema.get_check_constraints("salary_structure_lines")
    for table, columns in (("payroll_runs", {"period_id","revision"}), ("payroll_entries", {"run_id","employee_id"}), ("payroll_adjustments", {"period_id","reference"})):
        assert any(set(c["column_names"]) == columns for c in schema.get_unique_constraints(table)), table
    for table in ("payroll_runs","payroll_entries","payroll_entry_lines","payroll_adjustments"):
        assert schema.get_check_constraints(table), table
    for table, columns in (("payroll_access_grants", {"user_id","capability"}), ("payroll_periods", {"year","month","currency"}), ("payroll_events", {"period_id","version"})):
        assert schema.has_table(table)
        assert any(set(c["column_names"]) == columns for c in schema.get_unique_constraints(table)), table
    assert schema.get_check_constraints("payroll_periods")
    for table, columns in (("payroll_approvals", {"run_id"}), ("payroll_approvals", {"period_id","active_slot"}), ("payroll_approval_events", {"approval_id","version"}), ("payroll_finalizations", {"period_id"}), ("payroll_finalizations", {"run_id"}), ("payroll_finalizations", {"approval_id"})):
        assert any(set(c["column_names"]) == columns for c in schema.get_unique_constraints(table)), table
    assert schema.get_check_constraints("payroll_approvals")
    for table, columns in (("payroll_payslips", {"finalization_id","employee_id"}), ("payroll_payslips", {"entry_id"}), ("payroll_payslip_publications", {"payslip_id"})):
        assert any(set(c["column_names"]) == columns for c in schema.get_unique_constraints(table)), table
    assert schema.get_check_constraints("payroll_payslips")
    assert schema.get_check_constraints("payroll_payslip_events")

    # V11.7: additive tables on both supported engines, without fabricated payments.
    assert {"payroll_disbursements", "payroll_disbursement_events"} <= set(before["new_tables_required"])
    for table, columns in (
        ("payroll_disbursements", {"entry_id", "attempt"}),
        ("payroll_disbursements", {"entry_id", "active_slot"}),
        ("payroll_disbursements", {"reference"}),
        ("payroll_disbursement_events", {"disbursement_id", "version"}),
    ):
        assert any(set(c["column_names"]) == columns for c in schema.get_unique_constraints(table)), table
        assert schema.get_check_constraints(table), table
    from sqlalchemy import text
    with engine.connect() as connection:
        for table in ("payroll_disbursements", "payroll_disbursement_events"):
            assert connection.execute(text("SELECT count(*) FROM " + table)).scalar_one() == 0

    from sqlalchemy import text
    with engine.connect() as connection:
        for table in ("payroll_access_grants","payroll_periods","payroll_events","salary_components","salary_structure_versions","salary_structure_lines","employee_compensation","compensation_events","payroll_runs","payroll_entries","payroll_entry_lines","payroll_adjustments","payroll_run_events","payroll_approvals","payroll_approval_events","payroll_finalizations","payroll_payslips","payroll_payslip_publications","payroll_payslip_events"):
            assert connection.execute(text("SELECT count(*) FROM "+table)).scalar_one()==0

    assert any(set(c["column_names"]) == {"request_id", "version"} for c in schema.get_unique_constraints("hr_request_events"))
    from main import app
    from fastapi.testclient import TestClient
    from security import auth_rate_limiter
    auth_rate_limiter.reset()
    with SessionLocal() as db:
        assert db.scalar(select(models.Employee).where(models.Employee.employee_id=="LEGACY-001")).full_name == "Synthetic legacy employee"
        user = db.scalar(select(models.User).where(models.User.email=="legacy-hr@example.com"))
        assert user.token_version == 1 and user.password_hash == base64.urlsafe_b64encode(digest).decode()
        assert db.scalar(select(models.AuditLog).where(models.AuditLog.action=="LEGACY_EVENT")).details == "Preserve existing audit"
    client = TestClient(app)
    assert client.options("/people-friction", headers={"Origin":"https://www.humavelios.cv","Access-Control-Request-Method":"GET"}).headers.get("access-control-allow-origin") == "https://www.humavelios.cv"
    denied = client.options("/people-friction", headers={"Origin":"https://unrelated-preview.vercel.app","Access-Control-Request-Method":"GET"})
    assert denied.status_code == 400
    assert "access-control-allow-origin" not in denied.headers
    assert client.post("/auth/login",headers={"Origin":"https://unrelated-preview.vercel.app"},json={"email":"legacy-hr@example.com","password":password}).status_code == 403
    assert client.get("/people-friction").status_code == 401
    login = client.post("/auth/login", json={"email":"legacy-hr@example.com","password":password})
    assert login.status_code == 200, login.text
    radar = client.get("/people-friction")
    assert radar.status_code == 200, radar.text
    finding = next(row for row in radar.json()["findings"] if row["id"] == finding_id)
    assert finding["priority"]["score"] is not None
    assert finding["action"]["status"] == "in_progress"
    assert finding["action"]["notes"] == "Preserve this existing action"
    created = client.post("/v2/friction-radar",json={"title":"Synthetic migration signal","department":"Operations","severity":"High","summary":"Migration rehearsal"})
    assert created.status_code == 201, created.text
    manual_id = created.json()["id"]
    moved = client.patch(f"/v2/friction-radar/{manual_id}/transition",json={"status":"Investigating"})
    assert moved.status_code == 200, moved.text
    workspace = client.get("/people-friction/workspace")
    assert workspace.status_code == 200, workspace.text
    assert any(row["id"] == manual_id and row["native_status"] == "Investigating" for row in workspace.json()["manual"])
    employee_client = TestClient(app)
    assert employee_client.post("/auth/login",json={"email":"legacy-employee@example.com","password":password}).status_code == 200
    assert employee_client.get("/people-friction").status_code == 403
    assert employee_client.post("/v2/friction-radar",json={"title":"Denied","department":"Operations","summary":"Denied"}).status_code == 403
    # The main-branch query contracts must still work after upgrading.
    with SessionLocal() as db:
        employee = db.scalar(select(models.Employee).where(models.Employee.employee_id == "LEGACY-001"))
        db.add(models.PerformanceGoal(employee_id=employee.id, title="Second overdue goal",
            progress=15, status="In Progress", due_date=now-timedelta(days=25),
            created_at=now-timedelta(days=70), updated_at=now-timedelta(days=50)))
        db.add(models.OnboardingPlan(employee_id=employee.id, role_title="Analyst", department="Operations"))
        db.commit()
    full = client.get("/people-friction").json()
    assert len(full["findings"]) >= 2
    brief = client.get("/people-friction?summary_only=true&include_owners=false").json()
    assert brief["summary"] == full["summary"]
    assert brief["findings"] == [] and brief["available_owners"] == []
    limited = client.get("/people-friction?limit=1").json()
    assert limited["summary"] == full["summary"]
    assert limited["findings"] == full["findings"][:1]
    assert client.get("/people-friction?limit=0").status_code == 422
    goals = client.get("/goals").json()
    assert len(goals) == 2
    assert client.get("/goals?limit=1&skip=1").json() == goals[1:2]
    assert client.get("/goals?skip=-1").status_code == 422
    plans = client.get("/onboarding").json()
    assert len(plans) == 1
    assert client.get("/onboarding?skip=1&limit=1").json() == []
    assert client.get("/onboarding?limit=1").json() == plans
    # Existing tasks, completion and identifiers survive repeated generation requests.
    emp_id = plans[0]["employee_id"]
    task_resp = client.post(f"/onboarding/{emp_id}/tasks", json={"phase":"day_30","title":"Preserve completed task","category":"General","due_day":30})
    assert task_resp.status_code == 200
    task_id = task_resp.json()["id"]
    assert client.patch(f"/onboarding/tasks/{task_id}",json={"is_completed":True}).status_code == 200
    before = client.get("/onboarding").json()
    assert before[0]["progress"] == 100
    assert client.post("/onboarding/generate",json={"employee_id":emp_id}).status_code == 409
    assert client.get("/onboarding").json() == before
    assert employee_client.post("/onboarding/generate",json={"employee_id":emp_id}).status_code == 403
    admin_client = TestClient(app)
    assert admin_client.post("/auth/login",json={"email":"legacy-admin@example.com","password":password}).status_code == 200
    users = admin_client.get("/users").json()
    assert len(users) == 3
    assert admin_client.get("/users?skip=1&limit=1").json() == users[1:2]
    assert client.get("/users?limit=1").status_code == 403
    employees = client.get("/employees/search").json()
    assert len(employees) == 1
    assert client.get("/employees/search?limit=1").json() == employees
    assert client.get("/employees/search?skip=1&limit=1").json() == []
    assert client.get("/employees/search?limit=0").status_code == 422
    with SessionLocal() as db:
        archived = models.Employee(employee_id="ARCHIVED-001", full_name="Archived synthetic employee",
            email="archived@example.com", department="Operations", designation="Analyst",
            employment_type="Full-Time", date_of_joining=now-timedelta(days=90), status="Active",
            deleted_at=now)
        db.add(archived)
        db.commit()
    assert client.get("/employees/search").json() == employees
    assert employee_client.get("/employees/search?limit=1").status_code == 403
    assert employee_client.get("/people-friction?summary_only=true").status_code == 403
    assert client.get("/metrics/performance").status_code == 403
    assert employee_client.get("/metrics/performance").status_code == 403
    assert TestClient(app).get("/metrics/performance").status_code == 401
    metrics = admin_client.get("/metrics/performance")
    assert metrics.status_code == 200
    assert metrics.headers["cache-control"] == "no-store"
    observed = metrics.json()
    assert observed["total_requests"] > 0 and observed["total_sql_queries"] > 0
    assert observed["cache"]["ttl_seconds"] == 0
    assert "legacy-hr@example.com" not in metrics.text
    # Manager analytics must not embed organization-wide recruitment or lifecycle data.
    with SessionLocal() as db:
        db.add(models.User(email="legacy-manager@example.com", role="manager", is_active=True,
            password_hash=base64.urlsafe_b64encode(digest).decode(),
            password_salt=base64.urlsafe_b64encode(salt).decode()))
        db.add(models.Candidate(candidate_id="RELEASE-001", full_name="Synthetic candidate",
            email="release-candidate@example.com", role="Analyst", department="Operations",
            source="Synthetic", stage="Applied", applied_date=now))
        db.commit()
    manager_client = TestClient(app)
    assert manager_client.post("/auth/login",json={"email":"legacy-manager@example.com","password":password}).status_code == 200
    empty = manager_client.get("/analytics/summary")
    assert empty.status_code == 200
    assert empty.json()["total_employees"] == 0
    assert empty.json()["recruitment"] is None
    assert empty.json()["lifecycle"]["total_employees"] == 0
    assert manager_client.get("/lifecycle/summary").json()["total_employees"] == 0
    assert manager_client.get("/recruitment/summary").status_code == 403
    with SessionLocal() as db:
        direct = db.scalar(select(models.Employee).where(models.Employee.employee_id=="LEGACY-001"))
        direct.manager = "legacy-manager@example.com"
        db.add(models.Employee(employee_id="UNRELATED-001", full_name="Unrelated synthetic employee",
            email="unrelated@example.com", department="Other", designation="Analyst",
            employment_type="Full-Time", date_of_joining=now-timedelta(days=90), status="Active"))
        db.commit()
    scoped = manager_client.get("/analytics/summary").json()
    assert scoped["total_employees"] == 1
    assert scoped["lifecycle"]["total_employees"] == 1
    assert scoped["recruitment"] is None
    assert manager_client.get("/lifecycle/summary").json()["total_employees"] == 1
    full_hr = client.get("/analytics/summary").json()
    assert full_hr["total_employees"] == 2
    assert full_hr["lifecycle"]["total_employees"] == 2
    assert full_hr["recruitment"]["total_candidates"] == 1
    unrelated_id = next(row["id"] for row in client.get("/employees/search").json() if row["employee_id"] == "UNRELATED-001")
    assert manager_client.post("/onboarding/generate",json={"employee_id":unrelated_id}).status_code == 403
    new_plan = client.post("/onboarding/generate",json={"employee_id":unrelated_id})
    assert new_plan.status_code == 200
    assert new_plan.json()["tasks"]
    assert client.post("/onboarding/generate",json={"employee_id":unrelated_id}).status_code == 409
    # Recruitment V6: preserve records and restrict candidate mutations to HR.
    candidate = client.get("/candidates?department=Operations&role=Analyst&source=Synthetic").json()[0]
    cid = candidate["id"]
    assert client.get("/candidates?department=Other").json() == []
    for denied_client in (manager_client, admin_client, employee_client):
        assert denied_client.get("/candidates").status_code == 403
        assert denied_client.patch(f"/candidates/{cid}/stage?stage=Screening").status_code == 403
        assert denied_client.delete(f"/candidates/{cid}").status_code == 403
        assert denied_client.post(f"/candidates/{cid}/restore").status_code == 403
    assert TestClient(app).get("/candidates").status_code == 401
    assert client.patch(f"/candidates/{cid}/stage?stage=Invalid").status_code == 400
    moved = client.patch(f"/candidates/{cid}/stage?stage=Screening")
    assert moved.status_code == 200, moved.text
    assert moved.json()["email"] == candidate["email"]
    assert client.put(f"/candidates/{cid}?expected_updated_at=2000-01-01T00:00:00",json=candidate).status_code == 409
    assert client.delete(f"/candidates/{cid}").status_code == 200
    assert client.get("/candidates").json() == []
    assert client.get("/recruitment/summary").json()["total_candidates"] == 0
    assert client.get("/candidates?archived=true").json()[0]["id"] == cid
    assert client.patch(f"/candidates/{cid}/stage?stage=Offer").status_code == 404
    assert client.delete(f"/candidates/{cid}").status_code == 404
    restored = client.post(f"/candidates/{cid}/restore")
    assert restored.status_code == 200, restored.text
    assert restored.json()["stage"] == "Screening"
    assert restored.json()["email"] == candidate["email"]
    assert client.get("/candidates?archived=true").json() == []
    # V7: scoped alignment and non-destructive goal lifecycle.
    direct_goal = client.get("/goals").json()[0]
    gid = direct_goal["id"]
    cycle = direct_goal["cycle"]
    obj = client.post("/goals/alignment/objectives", json={"title":"V7 synthetic objective","cycle":cycle})
    assert obj.status_code == 201, obj.text
    oid = obj.json()["id"]
    payload = {"objective_id":oid,"goal_id":gid,"metric":"Completed tasks","target":10,"actual":2}
    assert manager_client.post("/goals/alignment/objectives",json={"title":"Denied","cycle":cycle}).status_code == 403
    assert employee_client.post("/goals/alignment/key-results",json=payload).status_code == 403
    kr = client.post("/goals/alignment/key-results",json=payload)
    assert kr.status_code == 201, kr.text
    kid = kr.json()["id"]
    assert client.post("/goals/alignment/key-results",json=payload).status_code == 409
    result = next(k for k in client.get("/goals/alignment").json()["key_results"] if k["id"]==kid)
    assert manager_client.patch(f"/goals/alignment/key-results/{kid}",json={"actual":3,"expected_updated_at":result["updated_at"]}).status_code == 200
    assert client.patch(f"/goals/alignment/key-results/{kid}",json={"actual":4,"expected_updated_at":"2000-01-01T00:00:00"}).status_code == 409
    outside = client.post("/goals",json={"employee_id":unrelated_id,"title":"Private unrelated goal","cycle":cycle})
    assert outside.status_code == 201, outside.text
    outside_id = outside.json()["id"]
    private = client.post("/goals/alignment/objectives",json={"title":"Private unrelated objective","cycle":cycle}).json()["id"]
    private_kr = client.post("/goals/alignment/key-results",json={**payload,"objective_id":private,"goal_id":outside_id})
    assert private_kr.status_code == 201, private_kr.text
    # V7 dashboard and status concurrency safeguards.
    filtered = "/goals?search=Private+unrelated&cycle=" + cycle
    assert len(client.get(filtered).json()) == 1
    assert client.get(filtered.replace("/goals?", "/goals/summary?")).json()["total_goals"] == 1
    assert sum(d["total"] for d in client.get(filtered.replace("/goals?", "/goals/intelligence?")).json()["departments"]) == 1
    assert manager_client.get(filtered.replace("/goals?", "/goals/summary?")).json()["total_goals"] == 0
    assert manager_client.get(f"/goals/intelligence?employee_id={unrelated_id}").status_code == 403
    assert employee_client.get("/goals/summary?archived=true").status_code == 403
    original = client.get(f"/goals/{outside_id}").json()
    changed = client.patch(f"/goals/{outside_id}/status",params={"expected_updated_at":original["updated_at"]},json={"status":"In Progress"})
    assert changed.status_code == 200, changed.text
    stale = client.patch(f"/goals/{outside_id}/status",params={"expected_updated_at":original["updated_at"]},json={"status":"Completed"})
    assert stale.status_code == 409, stale.text
    assert client.get(f"/goals/{outside_id}").json()["status"] == "In Progress"
    assert manager_client.patch(f"/goals/{outside_id}/status",json={"status":"Completed"}).status_code == 403
    scoped_alignment = manager_client.get("/goals/alignment").json()
    assert all(o["id"] != private for o in scoped_alignment["objectives"])
    assert all(k["goal_id"] != outside_id for k in scoped_alignment["key_results"])
    assert manager_client.delete(f"/goals/{outside_id}").status_code == 403
    assert employee_client.delete(f"/goals/{gid}").status_code == 403
    assert employee_client.get("/goals?archived=true").status_code == 403
    assert manager_client.get("/goals/intelligence").status_code == 200
    assert all(d["department"] != "Other" for d in manager_client.get("/goals/intelligence").json()["departments"])
    assert client.delete(f"/goals/{gid}").status_code == 200
    assert client.get(f"/goals/{gid}").status_code == 404
    assert all(k["goal_id"] != gid for k in client.get("/goals/alignment").json()["key_results"])
    assert any(g["id"] == gid for g in client.get("/goals?archived=true").json())
    assert client.post(f"/goals/{gid}/restore").status_code == 200
    assert any(k["goal_id"] == gid for k in client.get("/goals/alignment").json()["key_results"])
    manager_client.close()
    admin_client.close()
    client.close()
    employee_client.close()
    engine.dispose()
