# Changelog

All notable changes to HumaveliOS are documented in this file by implementation phase.

## [Phase 1B — Strict Role-Based Portals & Employee-Visible Updates] - 2026-12-07 (Branch: `phase-1b-strict-portals`)

### Added
- `backend/rbac_engine.py`, `backend/migrations/002_phase1b_portals_rbac_and_feed.sql`, and `backend/migrate_1b.py`: DB-backed `roles`, `permissions`, `role_permissions`, `field_policies`, `employee_change_events`, `notifications`, and `correction_requests` tables; centralized `authorize()` policy; per-role employee serializer; RFC 6238 TOTP verification for HR/Admin MFA; and transactional `employee_change_events` + notification writer.
- Dedicated Next.js login entry points (`/login/employee`, `/login/hr`, `/login/admin`) and role portals (`/portal/employee`, `/portal/hr`, `/portal/admin`) wired to `/api/auth/login` and `/api/backend/*`.
- `backend/tests/test_phase1b_portals_rbac.py`: Automated tests for portal-to-role isolation, generic mismatch errors, employee-visible record update feed, acknowledgement, correction requests + HR inbox decisions, and Admin vs. HR record separation.

### Changed
- Enforced strict Admin vs. HR separation in `backend/main.py` middleware (`403` for Admin on HR employee/candidate records) and added `/rbac/matrix`, `/portal/employee/summary`, `/portal/employee/feed/{id}/acknowledge`, `/portal/employee/correction-requests`, `/hr/correction-requests`, and `/notifications/{id}/read`.

## [Phase 1 — Critical Fixes & Security] - 2026-12-06 (Branch: `phase-1-critical-security`)
- Hardened backend sessions (DB-backed revocable sessions, PBKDF2-SHA256, password policy, rate limiting/lockout, generic non-enumerating recovery, security headers).
- Upgraded append-only server-side AuditLog and wired `/app/activity-logs` and `/app/users` to live backend BFF routes.
- Added last-admin protection and 30-day soft-delete/restore (`HV-08`), reconciled landing page claims (`HV-09`, `HV-18`), and cleaned login copy & UTF-8 encoding (`HV-22`, `HV-23`).
