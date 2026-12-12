-- Additive migration; apply only in an approved environment.
CREATE TABLE IF NOT EXISTS friction_task_dependencies (
    id SERIAL PRIMARY KEY,
    prerequisite_id INTEGER NOT NULL REFERENCES onboarding_tasks(id) ON DELETE CASCADE,
    dependent_id INTEGER NOT NULL REFERENCES onboarding_tasks(id) ON DELETE CASCADE,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_friction_task_dependency UNIQUE (prerequisite_id, dependent_id)
);
CREATE INDEX IF NOT EXISTS ix_friction_task_dependencies_prerequisite_id ON friction_task_dependencies(prerequisite_id);
CREATE INDEX IF NOT EXISTS ix_friction_task_dependencies_dependent_id ON friction_task_dependencies(dependent_id);
