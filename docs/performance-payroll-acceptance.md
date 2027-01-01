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

## PE7/PI7 provider readiness and live read-only acceptance (2027-01-01)

### Live acceptance on PE6/PI6

A previously authorized HR account signed in successfully. The production
Performance & Goals workspace opened; check-ins and 360 review administration
loaded their empty states. Payroll & Compensation and compensation planning
also opened, with no plans in scope. The payroll intelligence API correctly
returned "Payroll capability required" for this HR role. No grant was changed,
no demo records were created, and no real payroll or review was submitted.
Existing-record calibration, employee/manager review isolation and payroll
auditor acceptance still require the appropriate authorized scopes and records.
This is a read-only navigation and access-boundary check, not full lifecycle UAT.

### Disabled provider contracts

- `provider_transport.OpenAISelectionProvider` is an explicitly approved,
  fixed-destination, no-redirect Responses API transport. It sends enumerated
  aliases and categories only, uses structured output, sets `store:false`,
  limits output tokens and response size, and rejects incomplete/refused or
  invalid permutations. There is no application route, environment activation,
  default model, automatic retry or paid call. `store:false` is not a guarantee
  of zero retention; provider terms and privacy settings must be approved.
- `payroll_provider_pages.assemble_provider_pages` accepts only trusted page
  receipts with the same tenant, run, immutable revision, page sequence and
  totals. It strips unrelated fields, rejects duplicates and incomplete or
  oversized runs, and forwards only the existing normalized adapter fields.
  This is a fixture-tested contract, not a live Gusto/Zoho API client.
  Upstream identity, immutable revision and exact counts must be confirmed by
  the authorized loader; no provider revision is inferred from a mutable run.
  Never replace absent Zoho gross pay with total earnings.
- The Render service-level environment key inventory showed no live AI or
  payroll-provider keys; this inventory did not include linked env groups.
  No secret values were read. Neither provider is enabled by these changes.

### Activation checklist (owner authorization required)

1. AI: approve model, dedicated project and hard spending/request ceiling,
   data-retention/privacy terms and aggregate-only scope. Store key in the
   hosting secret manager, not source control or chat. Add a server-side
   quota/kill-switch and monitor request counts before wiring the transport.
2. Payroll: authorize one sandbox tenant/provider at a time and grant only
   payroll read scope. Verify OAuth lifecycle and tenant mapping, region,
   API version and finalized run status/revision with actual sandbox responses.
   Gusto: `payrolls:read`, documented single-payroll employee compensation
   pagination, reconcile explicit expected counts and all pages.
   Zoho: `ZohoPayroll.payrollrun.READ`, confirm region-specific organization
   ID, pay-run pagination and employee detail gross/net/deduction semantics.
   Reject unsupported scopes, missing totals and mutable/split snapshots.
   Never enable settlement, write or disbursement scopes.
3. Full role-specific UAT requires authorized dedicated employee, manager,
   HR reviewer and payroll auditor identities with synthetic non-production
   records. Production only read-only acceptance without changes to permissions.
4. Qualified payroll owner must validate India-specific statutory calculations
   and reconciliation; provider transport and fixture checks are not statutory
   certification. Production load testing requires agreed traffic ceiling,
   window, monitoring, abort criteria and hosting budget. Use isolated load
   validation first.

Provider documentation:
- https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses
- https://docs.gusto.com/embedded-payroll/reference/get-v1-companies-company_id-payrolls-payroll_id
- https://www.zoho.com/payroll/api/v1/payruns/
