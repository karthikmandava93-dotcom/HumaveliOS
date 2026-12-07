-- Migration 004: Phase 4 Performance Indexing for 5k/20k Scale
-- === UP ===
CREATE INDEX IF NOT EXISTS ix_employees_status_dept ON employees (status, department);
CREATE INDEX IF NOT EXISTS ix_friction_signals_status_dept ON friction_signals (status, department);
CREATE INDEX IF NOT EXISTS ix_employee_change_events_emp_vis ON employee_change_events (employee_id, employee_visible);

-- === DOWN ===
-- DROP INDEX IF EXISTS ix_employee_change_events_emp_vis;
-- DROP INDEX IF EXISTS ix_friction_signals_status_dept;
-- DROP INDEX IF EXISTS ix_employees_status_dept;
