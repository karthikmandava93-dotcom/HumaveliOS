# Performance and payroll production acceptance

## Automated release gate

Run all five GitHub workflows for the exact commit (Phase 1 CI, Performance
integration, Recruitment integration, Legacy PostgreSQL migration rehearsal,
Browser acceptance). Deploy the identical SHA to Render and then Vercel. Verify
production homepage and health, protected endpoints returning 401 for unauthenticated
access, and recent error logs. Record commit, deployment identifiers, and results
in issues #11 and #12. Synthetic CI is not live authenticated acceptance.

## Consistent source snapshots

Payroll intelligence, 360 evidence reads and calibration/planning reads capture
one transaction-scoped view (PostgreSQL repeatable-read/read-only; explicit
SQLite read transaction) before the authorization and domain queries. New
requests see newer commits. Tests use independent concurrent writers on isolated
SQLite and disposable PostgreSQL 16/18 CI databases; no production write is
performed. Payroll answers identify the current source revision and comparison
revision where applicable; calibration history records the exact linked review
draft revision, not merely the latest draft. Racing independent calibration
decisions must yield one approved result and one version conflict.

## Aggregate inference readiness and bounded scale

The OKR page and payroll audit expose deterministic attention summaries of fixed
categories and local counts. OKR counts cover the returned page only; categories
can overlap. Payroll counts cover the selected complete snapshot, not only the
current finding page. A synthetic provider can reorder the existing nonempty
categories by opaque aliases only; counts, identities, free text, dates and
money never enter the provider request. Invalid or partial results fall back to
deterministic order. Production supplies no provider and remains rules-only.
The synthetic suite exercises 5,000 payroll rows (the native calculation cap)
and asserts constant SELECT count for 1 versus 100 OKR results. External offline
adapters reject an oversized or incomplete manifest before normalizing rows.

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
