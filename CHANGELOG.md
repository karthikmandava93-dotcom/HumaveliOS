# Changelog

## [Phase 1 - Critical Fixes & Security] - 2026-12-06 (Branch: phase-1-critical-security)
- Hardened backend sessions (DB-backed revocable sessions, PBKDF2-SHA256, password policy, rate limiting/lockout, generic non-enumerating recovery, security headers).
- Upgraded append-only server-side AuditLog (actor_role, before/after redaction, IP, UA, allowed/denied result) and wired /app/activity-logs and /app/users to live backend BFF routes.
- Added last-admin protection and 30-day soft-delete/restore for users and employees (HV-08).
- Reconciled landing page claims and sample-data preview label (HV-09, HV-18); cleaned login copy and UTF-8 encoding (HV-22, HV-23).
