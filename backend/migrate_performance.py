"""Explicit additive indexes; never execute automatically at application startup."""
from sqlalchemy import inspect, text
from database import engine

INDEXES = (
    ("ix_employees_status_dept", "employees", ("status", "department")),
    ("ix_employees_active_id", "employees", ("is_active", "id")),
    ("ix_employees_manager", "employees", ("manager",)),
    ("ix_candidates_stage_updated", "candidates", ("stage", "updated_at")),
    ("ix_goals_emp_status_cycle", "performance_goals", ("employee_id", "status", "cycle")),
    ("ix_goals_created_id", "performance_goals", ("created_at", "id")),
    ("ix_onboarding_plans_status_created", "onboarding_plans", ("status", "created_at")),
    ("ix_onboarding_tasks_plan_completed_due", "onboarding_tasks", ("plan_id", "is_completed", "due_day")),
    ("ix_audit_logs_module_action_created", "audit_logs", ("module", "action", "created_at")),
    ("ix_friction_signals_status_dept", "friction_signals", ("status", "department")),
    ("ix_employee_change_events_emp_vis", "employee_change_events", ("employee_id", "employee_visible")),
)


def upgrade():
    schema = inspect(engine)
    for name, table, columns in INDEXES:
        actual = {col["name"] for col in schema.get_columns(table)}
        if not set(columns) <= actual:
            raise RuntimeError(f"Missing columns for index {name}")
        existing = next((idx for idx in schema.get_indexes(table) if idx["name"] == name), None)
        if existing and tuple(existing["column_names"]) != columns:
            raise RuntimeError(f"Existing index {name} has unexpected columns")
    with engine.begin() as conn:
        for name, table, columns in INDEXES:
            conn.execute(text(f"CREATE INDEX IF NOT EXISTS {name} ON {table} ({', '.join(columns)})"))


if __name__ == "__main__":
    import sys
    if sys.argv[1:] != ["up"]:
        raise SystemExit("Usage: python migrate_performance.py up (approved database only)")
    upgrade()
    print("Additive performance indexes verified and applied.")
