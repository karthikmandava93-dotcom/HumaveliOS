-- Migration 001: Phase 1 Critical Security, Session Revocation, Audit Log Enrichment, Soft Delete
-- Target: PostgreSQL (reversible)

-- === UP ===
CREATE TABLE IF NOT EXISTS user_sessions (
    id SERIAL PRIMARY KEY,
    session_id VARCHAR(64) NOT NULL UNIQUE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(128) NOT NULL UNIQUE,
    expires_at TIMESTAMP NOT NULL,
    revoked_at TIMESTAMP NULL,
    ip_address VARCHAR(64) NULL,
    user_agent VARCHAR(255) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    last_seen_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_user_sessions_user_id ON user_sessions(user_id);
CREATE INDEX IF NOT EXISTS ix_user_sessions_expires_at ON user_sessions(expires_at);
CREATE INDEX IF NOT EXISTS ix_user_sessions_revoked_at ON user_sessions(revoked_at);

ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP NULL;
ALTER TABLE employees ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP NULL;
ALTER TABLE candidates ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP NULL;
ALTER TABLE performance_goals ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP NULL;

ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS actor_role VARCHAR(50) NULL;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS before_data TEXT NULL;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS after_data TEXT NULL;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS ip_address VARCHAR(64) NULL;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS user_agent VARCHAR(255) NULL;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS result VARCHAR(20) NOT NULL DEFAULT 'allowed';

CREATE INDEX IF NOT EXISTS ix_users_deleted_at ON users(deleted_at);
CREATE INDEX IF NOT EXISTS ix_employees_deleted_at ON employees(deleted_at);
CREATE INDEX IF NOT EXISTS ix_candidates_deleted_at ON candidates(deleted_at);
CREATE INDEX IF NOT EXISTS ix_performance_goals_deleted_at ON performance_goals(deleted_at);
CREATE INDEX IF NOT EXISTS ix_audit_logs_actor_role ON audit_logs(actor_role);
CREATE INDEX IF NOT EXISTS ix_audit_logs_result ON audit_logs(result);

-- === DOWN ===
-- DROP INDEX IF EXISTS ix_audit_logs_result;
-- DROP INDEX IF EXISTS ix_audit_logs_actor_role;
-- DROP INDEX IF EXISTS ix_performance_goals_deleted_at;
-- DROP INDEX IF EXISTS ix_candidates_deleted_at;
-- DROP INDEX IF EXISTS ix_employees_deleted_at;
-- DROP INDEX IF EXISTS ix_users_deleted_at;
-- ALTER TABLE audit_logs DROP COLUMN IF EXISTS result;
-- ALTER TABLE audit_logs DROP COLUMN IF EXISTS user_agent;
-- ALTER TABLE audit_logs DROP COLUMN IF EXISTS ip_address;
-- ALTER TABLE audit_logs DROP COLUMN IF EXISTS after_data;
-- ALTER TABLE audit_logs DROP COLUMN IF EXISTS before_data;
-- ALTER TABLE audit_logs DROP COLUMN IF EXISTS actor_role;
-- ALTER TABLE performance_goals DROP COLUMN IF EXISTS deleted_at;
-- ALTER TABLE candidates DROP COLUMN IF EXISTS deleted_at;
-- ALTER TABLE employees DROP COLUMN IF EXISTS deleted_at;
-- ALTER TABLE users DROP COLUMN IF EXISTS deleted_at;
-- ALTER TABLE users DROP COLUMN IF EXISTS token_version;
-- DROP TABLE IF EXISTS user_sessions;
