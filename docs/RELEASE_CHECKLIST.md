# HumaveliOS Release & Verification Checklist

## Backend Tests
Run pytest from backend/.venv on test_phase1_security_audit.py, test_phase1b_portals_rbac.py, test_phase3_state_machines.py, test_phase4_scale.py, and test_phase5_compliance.py.

## Frontend Gates
Run npx tsc --noEmit, npm run lint, and npm run build inside frontend-app.

## Active Vite frontend
Run npm ci, npm run lint and npm run build inside frontend. Test using synthetic records only.

## Phase 1 regression checks (pending execution)
- Friction Radar: select a finding, change category/status to exclude it, verify details match a visible row; empty filters must show no details.
- Scan: reject thresholds outside 1–180 hiring days and 1–365 goal days; disable repeat scan while loading or saving.
- Overview: independently fail each of the five summary endpoints; successful modules must remain visible, failed metrics must not show zero, and Refresh must recover.
- Verify server-side access for admin, HR, manager and employee using existing RBAC tests; test cross-team and cross-employee access denial.
- Verify resolved signals are excluded from active alert counts (pending implementation review).

## Privacy and deployment gates
- Inspect tracked files and archive contents for local databases, environments, credentials and personal records. Ignore rules do not remove tracked files or history.
- If exposure is confirmed, rotate affected credentials and obtain separate approval for history remediation.
- Verify production CORS, trusted proxy, rate limiting and recovery response behavior without exposing secrets.
- Do not merge or deploy until tests pass and founder explicitly approves.
