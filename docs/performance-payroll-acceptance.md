# Performance and payroll production acceptance

## Automated release gate

Run all five GitHub workflows for the exact commit (Phase 1 CI, Performance
integration, Recruitment integration, Legacy PostgreSQL migration rehearsal,
Browser acceptance). Deploy the identical SHA to Render and then Vercel. Verify
production homepage and health, protected endpoints returning 401 for unauthenticated
access, and recent error logs. Record commit, deployment identifiers, and results
in issues #11 and #12. Synthetic CI is not live authenticated acceptance.

## Authorized authenticated acceptance (pending human sign-off)

Use a dedicated authorized non-production test workspace with synthetic records
for state-changing scenarios. Do not create demo production records, alter
production salaries, release real reviews or change grants for this checklist.
On production, authorized role holders can perform read-only navigation of
existing records without exporting confidential evidence.

- HR reviewer: inspect a closed quarter draft, check every cited check-in/feedback
  identifier against source evidence, confirm target changes are not compared
  as equivalent, verify unedited draft release fails, and edit before publication.
- Employee/reviewer: verify only assigned feedback and own released summary are
  visible; peer confidential evidence and HR operations remain inaccessible.
- Calibration: verify maker/checker separation and concurrency conflict; a
  proposal never updates payroll, compensation master or payment status.
- Payroll auditor: confirm authorized aggregate audit coverage and matched-cohort
  variance; verify unrelated employee-specific/multi-intent questions return no
  source or payroll evidence and revoked grants prevent access.
- Provider adapters: validate complete expected employee count, page counts,
  capture timestamp, provider and tenant mapping with synthetic loader inputs.
  Real provider connection, tenant authorization and live reconciliation require
  separately authorized credentials, costs, scope and privacy review.
- Payroll statutory acceptance: qualified payroll owner verifies calculation
  policy and statutory reconciliation outside this read-only intelligence layer.

External AI remains disabled; only a synthetic provider contract is exercised.
No production confidential evidence is transmitted; deterministic source-cited
synthesis and bounded aggregate payroll answers remain available. No autonomous
employment, compensation or payment decision is made.
