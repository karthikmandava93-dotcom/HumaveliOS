# AI Native HCM Core — incremental production architecture

## Current baseline and release order

The application already has opaque revocable sessions, RBAC, employee links,
lifecycle records, onboarding tasks/cohorts, offboarding cases/clearances,
versioned policy publication and acknowledgements, HR service requests,
work-item dependencies and payroll. Extend these authoritative records
rather than creating parallel employee or lifecycle stores.

| Phase | Scope | Acceptance criteria |
|---|---|---|
| HCM1 | Identity contract and security attention | Fresh credential and role; explicit link; admin-only aggregate signal monitor; expired/revoked/inactive boundaries; no raw security telemetry or automatic lockout |
| HCM2 | Organization configuration and health | Versioned department/location/job configuration; explicit reporting edges; cycle/invalid-link checks; safe migration with existing free-text fields preserved; HR/admin aggregate monitors |
| HCM3 | Personalized onboarding | Versioned reusable journey templates and HR-approved role/department applicability; preview then idempotent assignment; dependency/owner/due-date integrity and employee-specific progress |
| HCM4 | Separation and offboarding | Extend existing clearances, approval and evidence; effective-date checks, access/asset review and handoff; no automatic payroll disbursement or account revocation without authorized transition |
| HCM5 | Policy knowledge | Search only published policies visible to requesting employee; exact revision/section citations; no answers when evidence unavailable; AI off by default |
| HCM6 | IT assets | Inventory, assignment/return history, owner and condition; versioned transitions and unique serial/asset identifiers; scoped employee self-service and offboarding clearance evidence |
| HCM7 | Benefits | Versioned plans, eligibility and effective dates, election lifecycle and approval, employee-only information, no automatic payroll deductions |
| HCM8 | Integration acceptance | Disposable synthetic cross-module workflows, staged migration rehearsal, RBAC matrix, rollback compatibility, read-only production acceptance |

These are implementation phases, not claims that the later phases are
already available. No frontend redesign or pricing changes.

## HCM1 implemented auth/data contract (v1.0)

`GET /hcm-core/v1/context`: existing cookie or bearer credential only; the
credential is revalidated inside the read-only snapshot with the current
user role. Reply is no-store and includes own numeric user id, current role,
explicit **active** linked employee id (nullable), link availability, absolute
session expiry, schema version, and deployment workspace scope. It excludes
email, password, session id/token, permissions as grants, IP, and user agent.
Legacy email-match identity is not canonical for new integrations. A missing
explicit profile link never enables another profile's data. Authenticated
context is informational, not a bearer credential or authorization grant.

`GET /hcm-core/v1/identity/health`: requires active admin role and existing
`audit.read.all` permission; no permission seeding or modification on read.
Aggregated database-side counts in one repeatable-read snapshot. Units:
unexpired active-account session rows (not necessarily online); unexpired
session rows of inactive/deleted accounts (already denied by auth);
admin accounts with 3+ unexpired sessions; all active accounts with 4+
unexpired sessions; recorded denied login identifier clusters with 5+
failures in 24h; active employee/manager users lacking explicit active profile.
These counts can overlap. Thresholds are operational rules, not learned
risk scores or proof of compromise. Failed identifiers are spoofable.
No identities, raw IP, user agents, or hashes are sent to a model or returned.
Admin UI runs the check explicitly, clears stale data before refresh and
shows failure rather than a false healthy state.

The existing deployment has no verified multi-tenant isolation contract;
`deployment_workspace` explicitly identifies this boundary, not a tenant ID.
No new shared module may accept a client-provided workspace, role, user id
or employee id as proof of authority. Future multi-tenant support requires
a separate schema and migration plan with tenant-qualified keys and tests.

## Shared state and integration interface design for subsequent phases

The following are planned contract invariants, not an implemented event bus.

- Canonical identifiers: User.id for actor, Employee.id for person, explicit
  UserEmployeeLink for association; each module owns its own stable record id.
- Shared state envelope: schema_version, module, resource_type, resource_id,
  resource_version, current_status, effective_at (UTC/date as domain requires),
  recorded_at (UTC), and source reference. Caller receives only authorized
  fields. Implementation keeps financial, medical/benefit and HR-private data
  in their domain store; no unrestricted global employee-state dump.
- Commands: server derives actor from current credential; enforce capability,
  resource scope and allowed transition, require expected version for mutable
  objects, return 409 on stale versions. Enforce idempotency for cross-module
  requests by unique command key scoped to verified actor/workspace and
  canonical operation; reject reused keys with different parameters.
- Events: if a durable outbox is implemented, commit resource update and
  event in one transaction. Include event id, event type/version, source
  module and record id/version, occurred_at, actor id and correlation id.
  Never copy private payload fields into shared events; event consumers must
  reauthorize before fetching source data. At-least-once delivery requires
  deduplication by event id, bounded retries and monitored dead letters.
- Proposed event families: identity.link.changed, org.reporting.changed,
  onboarding.journey.assigned, onboarding.task.completed,
  offboarding.clearance.confirmed, policy.revision.published,
  asset.assignment.changed, benefits.election.approved. No implicit writes
  to downstream payroll or compensation master. Events are not proof that
  the receiving module has authority to perform a transition.
- AI: deterministic typed evidence first, permissions checked before retrieval,
  citations preserved; external model transport disabled until privacy, quota,
  region and provider approval. AI must not grant access, issue sanctions,
  choose benefits, terminate employment or settle payroll.
- Version compatibility: additive response fields are allowed; incompatible
  semantics use a new API version. Read snapshots are short-lived and never
  reused as authorization for a subsequent mutation.

References for design review: OWASP Authentication and Session Management
Cheat Sheets, NIST AI RMF 1.0. These are design inputs, not compliance
certification. https://cheatsheetseries.owasp.org/ ; https://www.nist.gov/itl/ai-risk-management-framework

## Release gate

All five GitHub workflows must pass for the exact SHA; deploy Render then
Vercel, verify live health and protected endpoints, inspect recent logs,
record results. Synthetic data only for state-changing acceptance; real
production acceptance is read-only with authorized accounts.

## HCM2 catalogue and health implementation

The additive `hcm_org_catalog` and `hcm_org_catalog_events` tables define
stable kind/code (department, location, job title), unique normalized names,
active/archive state, optimistic revision, and append-only change evidence.
HR with the existing people-record write permission can list/create/change
catalogue entries; only HR may see catalogue names. Admin can see aggregate
health through its existing aggregate permission; employees/managers cannot
access either organisation endpoint. Writes lock the actor, revalidate its
session/role, and use row version/unique database constraints. No delete,
implicit employee relink, reporting mutation or historical record overwrite.

Coverage compares trimmed/lowercased existing fields with an active catalogue
name; it is not a persistent assignment or fuzzy equivalence. PostgreSQL
and SQLite may differ for non-ASCII case folding. Missing/unmatched values are
reported separately; a configured catalogue does not imply all staff are mapped.
Explicit attendance reporting links are checked against active linked managers.
Structurally valid links can still be part of a cycle; cycle members are
counted separately using a bounded non-recursive traversal (10,000 links).
A missing explicit link is not automatically a defect (e.g. top-level roles).
Health output contains no employee identifiers or raw names. When link
capacity is exceeded the reporting result explicitly indicates unavailable.
No health score is invented and external AI remains disabled.

## HCM3 managed onboarding journeys

HR with the existing onboarding management permission can create immutable
template revisions, publish the latest revision, preview an eligible employee's
personalised journey (exact department/job match and recorded joining date),
and explicitly confirm assignment. No employee data, account access, or existing
onboarding plan is automatically changed. One published revision per code and
one assignment per employee are database-enforced. Assignment uses a digest of
the current preview and an actor-scoped idempotency key, so a stale confirmation
cannot silently create a different plan. Template tasks have unique stable keys,
owner roles, due days (1–90), and an acyclic prerequisite graph.

The versioned interface is `/hcm-core/v1/onboarding/templates` (GET/POST),
`/templates/{id}/publish`, `/preview`, and `/assign`. Managed plans remain in
the existing onboarding workspace, with additive journey metadata in the
existing plan response. The latter identifies template revision, task key,
owner role, prerequisite keys and the current actor's task-update eligibility.
The server rechecks explicit current profile/reporting links, capability and
prerequisites on each mutation; completed dependents must be reopened first.
Manager authority over a report does not include the employee-owned tasks.

Legacy plans remain unchanged. Legacy friction signals/actions and dependency
write paths exclude managed journey tasks until an explicit owner-aware
integration is implemented. Cancellation/reassignment, automatic workflow
execution and external AI recommendations are not included in this revision.
No inference service is invoked.


## HCM4 separation workflow

The HR-only `/hr-offboarding/workflow/v1` interface pages active exit cases
ordered by recorded last working day. It calculates calendar-day attention,
unassigned and unavailable pending clearance owners, outstanding issued letter
references and a deterministic next action. It exposes no exit feedback. It
does not invent deadlines or apply legal or payroll decisions.

`/hr-offboarding/cases/{id}/workflow/v1/preview` suggests only unassigned
pending knowledge-transfer clearance using the current explicit reporting link
and exit-interview clearance using an active HR case author. All other
clearances require manual selection. `/confirm` requires the version and
digest of the current reviewed preview; stale assignments are rejected.
Existing assignments remain untouched, including assignments to unavailable
owners that require HR review. Confirmation records one atomic audited case
event and does not complete clearances, issue documents, change employment
status, revoke access, or move money. External IT and payroll actions remain
integration handoffs requiring independently verified evidence. Existing
independent completion and letter version checks continue to govern the case.


## HCM5 current-policy knowledge contract

`POST /compliance/knowledge/v1/search` accepts a bounded natural-language
question and returns the `extractive_rules_v1` result contract. HR policy
managers and active explicitly-linked accounts can retrieve only current
Published revisions. No draft, archived receipt, employee-specific data,
or external model context is searched. A bounded parameterized database
prefilter and exact token comparison rank overlapping verbatim body spans
and matching headings. Each result cites the stable policy ID, code,
revision, title and exact source character offsets. Broad queries require
refinement; no matching evidence returns no-match rather than invented advice.
The database prefilter's non-ASCII case behavior varies by dialect, and
this is lexical retrieval rather than semantic or multilingual inference.

The policy client renders plain text evidence, opens the cited currently
published source by code, and clears results on question edits/failed reads.
No query history, embeddings or third-party AI calls are created by this feature.
The future model integration must be explicitly enabled, independently budgeted,
data-minimized, and restricted to this authorized published-policy evidence.


## HCM6 inventory and IT custody

The additive `hcm_it_assets`, `hcm_it_asset_custody` and
`hcm_it_asset_events` tables establish a unique immutable asset tag, one
current custody per asset, a versioned transition history and physical
return condition. HR with existing people-record write capability registers,
corrects unassigned equipment, confirms handover to an active linked account,
and records return and maintenance/retirement. Other workspace users can read
and acknowledge only their own custody through an explicit active profile
and existing own-profile permission. Historical views never expose a later
custodian, current asset version, or private serial number.

The `/hcm-core/v1/assets` access, inventory, eligible employee search, mine,
events, assign, acknowledge, return and state interfaces use current server
authorization, bounded pages, optimistic versions, database uniqueness and
serialized asset mutations. A damaged or incomplete return moves the inventory
record to Maintenance, not Available. Retirement retains history. No device
remote control, access revocation, automatic offboarding clearance, or
financial deductions are performed. HR may query inventory by employee for
separation handoff; physical clearance must remain independently confirmed.

## HCM7 — Benefits administration (v1)

HR Operations → Benefits provides versioned internal benefit plans, exact recorded department/job/employment-type eligibility, annual enrollment and effective date windows, and a paginated enrollment review queue. Management requires the shared `profile.write.hr` capability; employee requests require an explicit active linked employee profile and `profile.read.own`. Only a published current revision can be requested. Published or archived revisions remain historical, and changing a plan creates a new revision rather than changing an existing enrollment's terms. One pending or approved enrollment per employee, plan code and year is permitted. HR decisions require independent review, expected row version, and a recorded reason; approvals recheck active employee status and current eligibility. Employees can withdraw only their own pending requests. Archived plans preserve historical enrollments. State changes and review evidence are stored append-only in enrollment events.

The v1 benefits integration boundary records internal intent and HR decisions; it does not activate insurance coverage, submit provider enrollment, apply payroll deductions, collect medical/dependent data, or execute external inference. Provider credentials, approved benefits terms and data-processing authorization are separate prerequisites for such integration. Tests use synthetic employee profiles and do not modify production employees or grants.

## HCM8 — integration acceptance contract

The versioned machine-readable [integration manifest](hcm-core-integration-v1.json) identifies existing endpoint contracts, their domain owners, authorization gates and execution boundaries. It is documentation for internal integrations, not an access-grant mechanism or a public discovery endpoint. The integration acceptance suite loads the manifest and verifies route registration, anonymous denial, role separation, canonical linked identity, employee-only custody, and invalidation after synthetic link removal and session revocation across the modules. The existing per-module regression suites cover versioned transitions, individual workflows and failed mutation paths; the legacy PostgreSQL migration rehearsal covers additive production schema compatibility. No shared external event queue, automatic cross-domain side effects, externally inferred AI responses, or benefit-provider activation is implied by this manifest.
