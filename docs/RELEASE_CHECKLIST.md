# HumaveliOS release and rollback checklist

## Scope and authorization

- Work on `aarambh-2027`; no merge to main or production deployment without founder approval.
- Record exact approved release SHA, all five CI run links, current production frontend deployment ID and backend deploy ID before release.
- Active production frontend is Vite in `frontend/`. The separate `frontend-app/` is not the production release target.
- Do not change marketing pages, enable unreleased payroll disbursements, alter payroll grants or copy production personal data to staging as part of infrastructure releases.

## Automated gates

For the exact candidate commit require successful Phase 1 CI, Browser acceptance, Legacy PostgreSQL migration rehearsal, Performance integration and Recruitment integration.
- Backend: install requirements.txt and requirements-dev.txt; run every tests/test_*.py suite in an isolated process as in Phase 1 CI.
- Frontend: npm ci, node --test tests/workspaceAccess.test.js, npm run lint, npm run build and browser acceptance.
- PostgreSQL: require both configured version rehearsals and synthetic backup/restore checks.
- Never waive failed tests to release. CI is not proof of live deployment behavior.

## Database and staging

- Use an explicitly selected staging connection; verify the endpoint and database privately. Never paste credentials into logs or tickets.
- Set HUMAVELIOS_PREFLIGHT_DATABASE_URL to the approved read-only PostgreSQL target and run python release_preflight.py.
- For approved additive schema changes only, set HUMAVELIOS_MIGRATION_DATABASE_URL and run python controlled_migration.py (dry-run by default).
- Review pending tables, columns and indexes. Block on unexpected missing legacy tables/columns or conflicting indexes.
- Only with separate authorization run python controlled_migration.py --apply --confirm-target HOST/DATABASE using the exact approved target.
- Verify constraints, types, indexes, sequence definitions and synthetic record preservation separately; preflight does not validate all of these.
- Before any production schema change confirm recoverable backup/restore point, compatibility with the previous application build and an approved recovery plan. Never use a destructive downgrade as routine rollback.
- Existing backend startup still creates tables and seeds roles. Review this behavior against the release schema before starting the candidate backend.
- Staging currently has 63 tables, matching production table count at the time of V12.3 audit; this is not a guarantee of ongoing parity. Repeat checks at release.

## Coordinated release

1. Record approval, candidate SHA and previous known-good frontend/backend deployment identifiers.
2. Check Neon schema readiness, Render environment and Vercel project/root configuration. Confirm exact trusted origins, secure cookies, API proxy, SMTP readiness and connection pool budget; do not disclose secret values.
3. Verify the candidate against a staging backend and synthetic data before production. Never point staging test writes at the production API. Existing Vercel rewrite points at the production Render service; an ordinary frontend preview is not an isolated staging environment.
4. Confirm compatibility with the existing frontend and legacy bearer API clients. For this cookie migration, release backend first, verify health and legacy compatibility, then release the exact matching frontend SHA. Do not auto-promote a different SHA.
5. Verify the intended production aliases and both deployed revisions. Automatic deployment from the development branch remains disabled.
6. Check API health, frontend navigation, login, refresh, sign-out, expiry, denied cross-role access and sensitive document downloads. If a critical check fails, stop and follow rollback below.

## Functional and security acceptance

Use authorized test accounts and synthetic data in an isolated environment. Production checks should be read-only wherever possible.
- Authentication: employee ID/email login; HttpOnly Secure SameSite cookie; no access token in browser storage or cookie-mode response; session expiry and logout; MFA only if configured. Confirm recovery responses are generic, rate limits work and tokens are invalidated after password changes.
- Admin: account listing survives audit endpoint failure; role editing, employee link/unlink, password reset, self-deactivation/delete protection, modal keyboard focus and mobile layout.
- Friction Radar: selected details match a visible finding after filters; empty filters show no details. Reject thresholds outside 1–180 hiring days and 1–365 goal days. Prevent duplicate scan while loading/saving. Confirm resolved signals excluded from active alerts.
- Overview: fail each summary endpoint independently; available modules stay visible, unavailable metrics are not reported as zero, refresh recovers.
- RBAC: verify admin, HR, manager and employee server-side permissions, including denied cross-team and cross-employee access.
- Payroll: preserve explicit capabilities and independent approvals; employee sees own published payslips only; PDF download works with cookie authentication. Advanced disbursement features remain disabled by default. No real payment or grant changes for smoke testing.
- Review tracked files and archives for secrets, local databases and personal records. Rotate confirmed exposed credentials; history remediation requires separate approval.
- Record actual checks and results, not estimated improvements.

## Rollback and incident response

- Trigger: failed health check, authentication outage, unauthorized access, material payroll regression or unexpected schema modification.
- Stop further promotion. Capture non-sensitive error evidence, deployed SHAs, timestamps and affected routes.
- Obtain authorization for rollback and restore the recorded compatible frontend/backend revisions. For this release, restore frontend compatibility before reverting the backend if needed. Confirm the previous frontend can authenticate against the selected backend.
- Leave additive schema changes intact unless an explicitly authorized, independently tested database recovery is necessary. Do not drop tables, roll back production records or restore a database blindly.
- Recheck health, sign-in, role boundaries and payroll access after rollback. Record the incident and verified revisions before resuming work.

## Outstanding production gates

- Live cookie behavior through Vercel/Render, actual email delivery, individual MFA enrollment/enforcement, distributed rate limiting, and representative latency measurements are not established by CI.
- Transitive Python dependency locking and full staging constraint semantic validation remain follow-up work.
- No release is authorized merely because this checklist exists or CI passes.
