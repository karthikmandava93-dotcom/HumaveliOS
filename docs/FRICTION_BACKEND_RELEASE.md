# Friction Radar backend release gate

## Baseline
- Legacy schema: main commit 70e7119a087014b922fcec3c08181172eec01858.
- Development baseline: 68689e9c747c7fbfed4f31d279a5c15c3986e4e1.
- Vite /api rewrite points to Render. Actual Render branch, deployed SHA, database engine/schema and backups must be verified in the hosting console; do not infer from GitHub.
- Main has five commits not in development. They include database pooling/SQLite pragmas, GZip, summary cache and pagination, SQL instrumentation and /metrics/performance. Replacing main with development wholesale would lose these contracts. No merge is approved.

## Rehearsal
The frozen legacy model fixture contains schema definitions only. The test creates a new synthetic database, runs the existing additive migration runners twice, verifies model columns and existing employee, password hash, audit record and action identity, then exercises weighted findings and HR manual reporting with RBAC. CI also runs the same rehearsal against an isolated PostgreSQL 16 service. It never reads a production DATABASE_URL. No downgrade is used.

## Remaining release gates
1. Reconcile main-only backend changes individually; preserve the development session/RBAC/soft-delete controls. Review cache keys, invalidation, pagination, and metrics authorization; add contract and performance regression tests. Do not blindly copy main middleware.
2. Verify hosting plan, release SHA, environment variable names (not values), existing schema and migration privileges. Confirm secure cookie/auth configuration and expected re-login after legacy sessions are replaced.
3. Obtain a verified, restorable database backup. Rehearse on an approved isolated staging database with synthetic or sanitized records. Compare counts, schema, indexes, identity, action IDs, auth and all module API contracts. Test rollback of application version while retaining additive schema; never drop user/session/audit/signal data as rollback.
4. Only with explicit founder approval, schedule maintenance, apply reviewed additive migrations before starting new app (migrate.py up, migrate_1b.py up, migrate_3.py up; review 004/005 indexes and constraints against actual schema). Do not run this on production until prerequisites are verified. Confirm backup restore and monitoring.
5. Verify authenticated role-specific scan, priority and evidence coverage, manual report creation/transition, existing saved actions and all modules on staging before production; monitor errors after release.

No production changes are made by this commit. A synthetic migration pass does not prove compatibility with the actual production database or reconcile branch divergence.

## Phase 2: API reconciliation (development)
Restores optional skip/limit for user, goal and onboarding lists and limit/summary_only/include_owners for Friction Radar. Authorization is evaluated before paging. Radar totals are computed over all scoped findings, not the returned page. Batches user links, goal employee metadata and onboarding tasks by selected IDs; no global summary cache or shared role data is introduced. Adds these contracts to the legacy database rehearsal on SQLite and PostgreSQL. Still outstanding: main-only caching, monitoring endpoint, GZip/pooling/index review, wider contract and load testing, staging validation and production approval. The summary-only flag reduces response size, not scan computation.

## Phase 3: conservative performance reconciliation
Development now has opt-in additive index migration (migrate_performance.py up), bounded PostgreSQL connection pool defaults (5+5 per worker), gzip, admin-only process-local latency/SQL-count monitoring and GET request-local manager scope memoization. Legacy cross-request HR response caching is deliberately not ported: commit invalidation is process-local and may race concurrent computations, and cached scope can outlive authorization changes. No raw paths, SQL text or payloads are recorded. SQL metrics count successful cursor executions only. No public timing/SQL headers are restored; the metrics endpoint retains aggregate latency and query counts. PostgreSQL index application is rehearsed twice on disposable CI databases. Confirm production connection budget, SQLite pragmas, any consumers of legacy cache-specific metrics or headers, and load characteristics before release. Shared response caching, full main-branch reconciliation and staging remain outstanding.

## Phase 4: release preflight and focused security audit
- Restore employee-search skip/limit after role filters; exclude archived employees from search. Add regression coverage to the isolated migration rehearsal.
- COOKIE_SECURE=true now forces secure authentication cookies when the reverse proxy reports HTTP. HTTPS always uses Secure even when the option is false. Verify the actual proxy scheme and cookie behavior in staging.
- Read-only preflight: a trusted operator sets HUMAVELIOS_PREFLIGHT_DATABASE_URL securely to an approved PostgreSQL endpoint using a read-only role, then runs python release_preflight.py from backend. Do not share or print the URL. The tool does not import main.py or perform DDL/DML. Exit 0 means named tables/columns/indexes checked, 1 means expected migration pending, 2 means blocked/error. These are metadata checks, not release approval; types, constraints and permissions need separate review. Never point at an unapproved target.
- Remaining security gates: review broad Vercel CORS regex and cookie-auth cross-origin protections against actual hosting topology; confirm proxy trust and rate-limit behavior across workers (current limiter is process-local); review all role-scoped endpoints for soft-delete and field isolation, including non-search modules. Validate production secret handling, dependency audit and backups privately. No full security certification claimed.
- Remaining compatibility gates: verify full main-only business response semantics and performance under load; explicit decision required for legacy global cache/public timing headers and SQLite pragmas, not automatically restored. No Render deployment or production database access in this phase.
