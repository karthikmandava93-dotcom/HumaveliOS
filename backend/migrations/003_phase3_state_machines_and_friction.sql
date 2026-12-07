-- Migration 003: Phase 3 State Machines & Friction Radar Signals
-- === UP ===
CREATE TABLE IF NOT EXISTS friction_signals (
    id SERIAL PRIMARY KEY,
    title VARCHAR(200) NOT NULL,
    department VARCHAR(100) NOT NULL,
    severity VARCHAR(32) NOT NULL DEFAULT 'Medium',
    status VARCHAR(32) NOT NULL DEFAULT 'Open',
    summary TEXT NOT NULL,
    resolution_note TEXT NULL,
    owner_user_id INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- === DOWN ===
-- DROP TABLE IF EXISTS friction_signals;
