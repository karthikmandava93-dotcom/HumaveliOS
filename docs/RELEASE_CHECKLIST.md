# HumaveliOS Release & Verification Checklist

## Backend Tests
Run pytest from backend/.venv on test_phase1_security_audit.py, test_phase1b_portals_rbac.py, test_phase3_state_machines.py, test_phase4_scale.py, and test_phase5_compliance.py.

## Frontend Gates
Run npx tsc --noEmit, npm run lint, and npm run build inside frontend-app.
