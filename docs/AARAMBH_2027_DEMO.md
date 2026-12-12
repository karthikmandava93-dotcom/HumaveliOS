# HumaveliOS — AARAMBH 2027 demonstration

**Know who needs you next.**

## Problem and solution
HR teams manually monitor candidate stages, onboarding tasks and performance goals. HumaveliOS surfaces operational delays, explains priority, recommends human-reviewed interventions and records outcomes. It does not rank people or automate consequential employment decisions.

## Local setup (isolated synthetic data only)
Use Python 3.12 and Node 22. From backend, install requirements.txt and requirements-dev.txt in a local virtual environment. Run python demo_seed.py aarambh_demo.db (must be a new file). Set DATABASE_URL to the exact SQLite URL printed by the script and use the generated HR login locally. Start python -m uvicorn main:app --port 8000. From frontend run npm ci and npm run dev. Open localhost:5173. Never record or publish credentials, real personnel data, tokens, .env files or database files. Use a private local browser session. Do not deploy without founder approval.

## Suggested 4-minute recording
- 0:00–0:30: Introduce the manual monitoring problem and synthetic data.
- 0:30–1:10: Scan Radar. Show recruitment, onboarding and goal signals.
- 1:10–1:55: Explain score, verified dependency, evidence coverage and recommended owner.
- 1:55–2:40: Open Action Centre. Review intervention, confirm owner and deadline, save in progress.
- 2:40–3:10: Mark action resolved after describing a simulated human intervention. Show audit timeline and queue update.
- 3:10–3:45: Show Business Impact recorded resolution event and separate assumptions-based ROI calculator.
- 3:45–4:00: Summarize human oversight and brand promise.

Record actual operation, including how the project was built. Do not claim a measured business saving from synthetic records. For timing comparison, perform the same defined triage task manually and with Radar, record elapsed times and sample size, disclose synthetic setup and limitations.

## Submission draft
Project name: HumaveliOS — Intelligent People Friction Radar
Problem: fragmented manual monitoring delays HR interventions.
Solution: a rules-based explainable workflow intelligence engine connecting recruitment, onboarding, goals, action tracking and measured activity.
Beneficiaries: HR operations, recruitment teams and authorized managers.
Impact: potential reduction in manual monitoring and faster intervention; quantify only after a controlled demonstration. ROI scenario estimates are not observed savings.
Workflow: authenticate, detect, prioritize, inspect evidence, approve action, monitor deadlines, record resolution.
Tools: React, Vite, Python, FastAPI, SQLAlchemy, GitHub Actions; deterministic rules, not a trained ML model.

## Release gates (not yet certified)
- Verify latest CI, API integration and actual browser rendering across desktop/tablet/mobile and roles.
- Validate PostgreSQL migrations in isolated staging.
- Reconcile manual and automatically detected signal lifecycles; do not claim complete integration before verification.
- Scheduled external notifications are not implemented; reminders are on-demand in-app.
- Complete dependency management UI and review concurrent writes, session/CSRF, CORS, audit data and historical repository exposure.
- Confirm event eligibility for existing codebases, submission requirements, and deadline with organizer.
- Prepare actual recording and submission links; obtain founder approval before any merge or deployment.
