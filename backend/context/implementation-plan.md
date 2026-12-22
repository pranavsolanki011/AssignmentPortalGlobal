# Backend Modular Implementation Plan

Status: proposed implementation roadmap; not evidence of completed
architecture migration.

## Goal

Refactor the existing FastAPI backend into a modular monolith while preserving
the deployed API contracts, database data, table names, foreign keys, and
Alembic history. The application remains one deployable process and one
PostgreSQL database unless a later decision explicitly changes deployment.

Every refactored module must follow this responsibility pattern:

```text
modules/<module>/
  core/                   # Module-local integration/configuration only
  routers/                # Thin FastAPI HTTP controllers
  services/
    interfaces/           # Narrow service contracts
    <use_case>_impl.py    # Use-case orchestration
  repositories/
    interfaces/           # Narrow persistence contracts
    <entity>_repository.py
  schemas/                # Pydantic request/response DTOs
  models/                 # SQLAlchemy ORM models
  domain/                 # Optional policies/invariants
  tests/                  # Module-owned tests
```

The deployable entry point remains `backend/main.py` with `main:app`.
Modules are not separate services and do not need independent `main.py` files.

## Non-negotiable constraints

- Preserve existing prefixes, route methods, response shapes, status behavior,
  authentication behavior, and assessment token behavior.
- Preserve ORM table names, primary keys, foreign keys, data, and migration
  history.
- Use forward-only Alembic migrations. Do not add startup SQL or use
  `create_all()` as a substitute for migrations.
- Do not implement tenant control, fine-grained RBAC/OTP, persistent
  embeddings, or Judge0 merely as a consequence of moving files.
- Use server-derived authorization context; do not accept a client tenant ID as
  authorization.
- Split and integrate work by module owner. Do not rewrite the whole backend in
  one unbounded change.

## Branch and release workflow

Use the following branch names for implementation work:

```text
<type>/<issue-number>-<task-abbreviation>
```

| Branch type | Example |
| --- | --- |
| Feature | `feature/<feature-number>-<task-abbreviation>` |
| Bug fix | `bugfix/<bug-number>-<task-abbreviation>` |
| Production hotfix | `hotfix/<bug-number>-<task-abbreviation>` |
| Documentation | `docs/<task-number>-<task-abbreviation>` |
| Refactor | `refactor/<task-number>-<task-abbreviation>` |
| Test | `test/<task-number>-<task-abbreviation>` |
| CI | `ci/<task-number>-<task-abbreviation>` |
| Chore | `chore/<task-number>-<task-abbreviation>` |

Keep task abbreviations short, lowercase, and hyphen-separated.

Use permanent integration and release branches in this order:

```text
feature/* / bugfix/* / hotfix/* / docs/* / refactor/* / test/* / ci/* / chore/*
    |
    v
develop
    |
    | Pull Request
    v
staging
    |
    | QA approval
    v
main
    |
    v
Production
```

- Create work branches from `develop`, except for urgent production hotfixes,
  which may be created from `main`.
- Merge completed work into `develop` through a pull request.
- Promote `develop` to `staging` through a pull request for QA.
- Promote `staging` to `main` only after QA approval. `main` is the
  production-release branch.
- For an urgent production hotfix, open a pull request from `hotfix/*` into
  `staging`, obtain QA approval, promote to `main`, and merge the fix back into
  `develop`.
- Do not commit directly to `develop`, `staging`, or `main`.

## Target module mapping

| Current implementation | Target ownership | Notes |
| --- | --- | --- |
| `modules/auth` | `identity_access` and `organization` over time | Initially retain `/auth` and package names. Split employee authentication/identity from organization employee data when rules justify it. |
| `modules/onboarding` | `candidate_lifecycle` | Preserve candidate registration, invitations, assignment, transfer, audit, and media workflows. |
| `modules/admin_questionaire` | `organization` and `question_bank` | Initial structural split should separate organization/project configuration from question authoring. |
| `modules/hat` | `assessment` and `proctoring` | Separate assessment delivery/results from face verification, violations, and test media. |
| `modules/verification` | `assessment` review/grading | Keep pending-answer and manual-marking APIs while removing private onboarding/HAT imports. |
| New module | `tenant_control` | Future only; introduce after one-tenant provisioning and migration decisions are approved. |
| New module | `coding_assessment` | Future only; use a fake execution port and durable state before any live Judge0 integration. |

Package renames may break imports and external tooling. Rename only after stable
module APIs and compatibility test coverage exist.

## Phase 0: Characterization and baseline

1. Create `backend/tests/` and module test directories.
2. Add tests for health, OpenAPI route registration, authentication, and
   representative CRUD flows.
3. Record candidate registration, invitation, assessment start/submit,
   face-check, manual-review, and export response shapes.
4. Add database fixtures or use isolated test databases; never run destructive
   tests against a shared developer database.
5. Establish migration upgrade/downgrade checks for a representative database
   snapshot.
6. Capture current known limitations and test commands in `context.md`.

Live comparison status: the configured PostgreSQL database is currently closer
to the future ERD than to the SQLAlchemy baseline. It has no
`alembic_version` table and contains tenant, RBAC/OTP, candidate onboarding,
and candidate biometric tables. Do not autogenerate or apply migrations until
the database owner explicitly selects whether to create a current application
baseline, migrate the data from the ERD shape, or reconcile both schemas.

Exit criteria:

- Existing route behavior is covered by characterization tests.
- Module ownership and shared schema dependencies are documented.
- The team can run the smallest relevant test command locally.

## Phase 1: Shared application infrastructure

Create or stabilize application-owned infrastructure in `backend/core/`:

- settings
- SQLAlchemy engine/session and `get_db`
- JWT/security dependencies
- database error and HTTP response helpers
- storage adapter/ports
- email adapter/ports
- common test fixtures

Do not move business rules into `core/`. Shared code must remain reusable across
domains.

Exit criteria:

- Database/session wiring and external integrations have explicit owners.
- Shared adapters can be replaced or faked in tests.

## Phase 2: Pilot one cohesive module

Start with one low-risk module or a bounded vertical slice, preferably
question-bank CRUD or employee lookup. Move only:

1. Pydantic schemas into `schemas/`.
2. SQLAlchemy models into `models/`, preserving imports and table metadata.
3. Router functions into `routers/`.
4. A narrow service interface into `services/interfaces/`.
5. One use-case implementation into `services/`.
6. SQLAlchemy repositories into `repositories/`, with one owner per aggregate.

Compatibility:

- Keep legacy module-level imports forwarding to the new locations until all
  callers are migrated.
- Keep route prefixes and response envelopes unchanged.
- Register all moved models with Alembic metadata.

Exit criteria:

- The pilot has passing module, route, and database tests.
- Cross-module coupling is lower rather than just relocated.
- `main.py` behavior is unchanged.

## Phase 3: Refactor modules incrementally

Perform modules in dependency order:

1. `identity_access`/employee organization dependencies
2. `organization`
3. `candidate_lifecycle`
4. `question_bank`
5. `assessment`
6. `proctoring`
7. `verification`/grading against assessment public APIs

For each module:

- Replace broad `services.py` functions with focused use cases only where a
  coherent workflow boundary exists.
- Add repository interfaces only where an adapter, test, or future tenant scope
  requires a real boundary.
- Split oversized routers by resource/use case instead of creating one file per
  existing function.
- Replace private cross-module imports with stable application interfaces.
- Keep SQLAlchemy relationships across modules only while migration compatibility
  requires them.

`onboarding/services.py`, `hat/services.py`, and
`admin_questionaire/routes.py` are split targets; do not treat line count alone
as a technical design requirement.

Exit criteria per module:

- No route directly executes SQLAlchemy queries or provider SDK calls.
- No private repository is imported by another module.
- Existing API and data behavior is covered.
- The module can be tested with fake external ports.

## Phase 4: Tenant and authorization foundation

Excluded from the current migration scope. Do not add tenant, RBAC/OTP,
candidate onboarding, or persistent biometric tables as part of the baseline
or structural refactor.

This phase starts only after product decisions are confirmed.

1. Introduce one tenant and backfill existing organization-owned rows.
2. Resolve organization-user tenant context from server-side membership.
3. Keep candidates separate from organization users.
4. Add tenant-scoped repository queries and server-derived tenant context.
5. Preserve assessment, export, media, and background-task isolation.
6. Implement subscription entitlements centrally after their grace/run-off
   policy is approved.

Do not implement broad RBAC/OTP or candidate biometric storage in a structural
refactor phase.

Exit criteria:

- Negative cross-tenant tests cover routes, exports, media, background tasks,
  and candidate tokens.
- Migration backfill and constraints are verified against representative data.
- Context documents are updated with confirmed behavior.

## Phase 5: External integration hardening

1. Move GCS/local media operations behind narrow storage ports.
2. Move SMTP/email workflows behind an application-facing email adapter.
3. Keep face verification behind a proctoring/biometric port.
4. Keep any future Judge0 integration behind a fakeable code-execution port.
5. Do not add a live Judge0 service or durable queue without runtime and
   deployment approval.

## Required validation at every phase

Run the smallest relevant tests first, then broaden:

```bash
cd backend
python3 -m compileall -q .
pytest -q tests/
alembic current
alembic heads
```

For migration changes, use a representative database snapshot and run upgrade,
query, and downgrade/rollback validation as appropriate. Do not rely on startup
`create_all()` or direct schema changes.

Smoke checks:

```bash
curl http://127.0.0.1:8000/
curl http://127.0.0.1:8000/health
curl http://127.0.0.1:8000/openapi.json
```

## Completion checklist

- [ ] Characterization tests cover all preserved public behavior.
- [ ] Every migrated module has the required folder and dependency boundaries.
- [ ] Legacy route prefixes and response shapes remain compatible.
- [ ] Database tables and migration history are preserved.
- [ ] Routes do not execute persistence/provider work directly.
- [ ] Cross-module private imports are removed or replaced by public APIs.
- [ ] External providers are behind narrow replaceable interfaces.
- [ ] Tenant and authorization policies are tested if tenant support is added.
- [ ] `context.md` and this plan are updated for any changed decision.
- [ ] README setup and operational commands remain accurate.

## Live ERD-to-current-baseline reconciliation plan

The live testing database was compared with the ORM baseline and is in a future
ERD shape that is not compatible with the current application. No migration
has been generated or applied.

### Scope

Create a separate reconciliation migration plan for the live database if the
database owner confirms that the current application models are authoritative.
The plan must:

- preserve candidate and assessment data;
- restore current integer primary and foreign-key identities;
- restore current table and column names;
- restore current status values and constraints;
- remove or decommission only the future-ERD objects that are explicitly
  approved for this migration;
- exclude tenant, subscription, RBAC/OTP, candidate onboarding, and candidate
  biometric objects from the baseline migration unless separately approved;
- keep Judge0/coding-assessment tables out of scope.

Do not remove future tables blindly as a side effect of this reconciliation.
Their ownership, data migration needs, and decommission policy require a
separate decision.

### Mandatory pre-migration evidence

1. Take and retain an encrypted database backup and record the current revision.
2. The live database currently has no `alembic_version` table, so establish the
   existing migration lineage before generating revisions.
3. Inventory row counts and relationships for all affected tables.
4. Build a map from future-ERD candidate, employee, question, assignment,
   attempt, answer, violation, and audit records to current table identities.
5. Decide how UUID question IDs, UUID candidate IDs, and renamed attempt IDs
   are backfilled into integer keys.
6. Verify duplicate emails, duplicate candidate-project assignments, orphaned
   foreign keys, invalid enums/status values, and JSON values.
7. Run reconciliation against an isolated copy of the live database.

### Data-preserving migration stages

1. **Expand**
   - Add current-named columns, integer compatibility IDs, and compatibility
     constraints while retaining future-ERD columns.
   - Add indexes needed for backfill and validation.

2. **Backfill**
   - Populate current candidate fields from future candidate and employee
     records.
   - Map future assignment, attempt, answer, violation, project-category,
     question, and audit records to current-compatible fields.
   - Populate `candidate.cid`, `test_assigned_to_candidate.test_id`, integer
     question IDs, and current foreign keys using deterministic mappings.
   - Preserve audit evidence and source UUIDs temporarily for rollback.

3. **Validate**
   - Verify every candidate, assignment, attempt, answer, violation, and audit
     row has exactly one mapped current row.
   - Verify candidate, project, employee, question, and attempt foreign keys.
   - Verify status and enum values against current check constraints.
   - Verify candidate email uniqueness and candidate-project uniqueness.
   - Run representative API and export flows against the migrated copy.

4. **Contract**
   - Only after successful validation and application cutover, remove obsolete
     future-ERD columns and constraints.
   - Do not remove tenant, OTP, RBAC, subscription, onboarding, or biometric
     tables unless a separate migration explicitly authorizes it.
   - Establish the Alembic revision as the baseline only after migration state
     has been proven.

### Exact table and column mapping

The mappings below describe an expand/backfill reconciliation only. They are
not approved migration instructions, and no live-table rename or conversion
should be executed until the cutover gates pass.

`source_uuid` and `source_legacy_id` compatibility columns may be used only
during migration and must be retained by a separately approved policy until
cutoff. Do not expose these migration columns through API contracts.

| Current table | Future/live table | Primary/unique mapping | Current/required column mapping |
| --- | --- | --- | --- |
| `departments` | `departments` | live `id` -> current `id` | `name` unchanged; live `tenant_id` is excluded and requires separate tenant migration approval |
| `roles` | `roles` | live `id` -> current `id` | `name` from live `name`; live `code` and `tenant_id` are excluded |
| `programmes` | `programmes` | live `id` -> current `id` | `name`; live `department_id` mapped to current department ID; live `tenant_id` excluded |
| `projects` | `projects` | live `id` -> current `id` | `name`, `programme_id`, `pass_mark`, `test_duration_minutes`, `total_questions`; live `tenant_id` excluded |
| `employee` | `employee` | live `id` -> current `id`; live `(tenant_id,email)` and `(tenant_id,employee_code)` become compatibility evidence | live `full_name` split deterministically into `first_name`/`last_name`; live `email` -> `email`; live `employee_code` -> temporary mapping for `username` until a one-to-one username rule is approved; live `department_id` -> `department_id`; live `parent_id` -> `parent_id`; password, role, programme, project, active/deactivation, and created fields require separate current-data backfill decisions |
| `project_categories` | `project_categories` | live `id` -> current `id` | live `project_id` -> `project_id`; live `category_id` resolved to `question_categories.display_name` -> `category_name`; live `weightage` converted from double precision to `NUMERIC(5,2)`; live `created_at` backfilled |
| `question_categories` | `question_categories` | source-only/currently excluded | live categories become `project_categories.category_name` values; retain `tenant_id` and category IDs until reconciliation cutoff |
| `candidate` | `candidate` | live `id` -> compatibility map -> current `cid`; live `(tenant_id,email)` uniqueness informs current lower-email uniqueness | live `first_name` -> `first_name`; `last_name`; live `email` -> `candidate_email`; live `phone` -> `contact_number`; live candidate fields must map `candidate_photo`, `dob`, `fathers_name`, `address`, `city`, `pincode`, `county`, `right_to_work`, `source`, `resume`, `registration_status`, `registration_token`, expiry, mail status, and `employee_id` from current records or explicit defaults; live `tenant_id` and `lifecycle_stage` excluded or mapped only under a separate approved decision |
| `candidate_test_assignment` | `candidate_test_assignment` | live `id` -> current `id`; live `invite_token` -> current `test_token` | live `candidate_id` -> mapped current candidate CID; live `project_id` -> current project ID; live `invited_by_employee_id` -> current `employee_id`; live status enum `PENDING/IN_PROGRESS/COMPLETED/EXPIRED` mapped to current `INVITED/IN_PROGRESS/COMPLETED` using separate product/row-level rules; add `invitation_type`, mail status, sent/completion timestamps, and created timestamp through approved backfill |
| `question_bank` | `question_bank` | live UUID `id` -> compatibility map -> current integer `id` | live `question_text` -> `question`; live `category_id` resolved to project-category mapping; live `project_id` is currently absent from the live ERD and must be derived from the project/category or assignment scope; live `question_type` normalized to `objective/subjective/code`; live `difficulty` normalized to `easy/medium/hard`; live `marks`, `options`, `correct_answer`, active flag, URL, timestamps, and metadata mapped under explicit rules |
| `test_assigned_to_candidate` | `test_assigned_to_candidate` | live `id` -> compatibility map -> current `test_id`; live `(assignment_id,attempt_number)` maps to current one-attempt `assignment_id` | live `assignment_id` -> current assignment ID; live `total_score` -> `total_marks` only after a score/marks conversion rule is approved; live `passed` -> no direct current column; live `proctoring_review_status` -> `is_flagged` and violation data under an explicit rule; live `attempt_number` is excluded unless multiple attempts become an approved current feature; live timestamps and video path require current backfill |
| `question_assigned_to_candidate` | `question_assigned_to_candidate` | live `id` -> current `id`; live UUID question ID -> mapped integer question ID | live `test_attempt_id` -> mapped current `test_id`; live `candidate_response` -> `answer_text`; live `final_marks_awarded` -> `marks_awarded`; live `graded_at` -> `submitted_at` or separate grading timestamp by an approved rule; live `graded_by_employee_id` has no current assigned-answer owner column and must remain in audit-only data unless the model is extended; live `ai_suggested_score` and `ai_evaluation_feedback` excluded unless a future model migration adds them |
| `test_violation` | `test_violation` | live `id` -> current `id` | live `test_attempt_id` -> mapped current `test_id`; live `violation_type` normalize to current `VARCHAR(50)` values; live `severity` must map to a separate future field or be converted to `violation_count`/excluded; live `occurred_at` and count require backfill |
| `invitation_audit_log` | `invitation_audit_log` | live `id` -> current `id` | live `candidate_id` -> mapped candidate CID; live `assignment_id` -> mapped assignment ID; live `event_type` -> `invitation_type`/`status`/`details` using explicit event conversion; employee identity and candidate email require backfill from candidate/employee/assignment records; live timestamps -> `created_at` |

#### Mapping invariants

- Integer IDs in the current schema must be assigned deterministically in an
  isolated migration rehearsal. UUID or string source IDs must not be reused as
  integer current IDs.
- Store source-ID compatibility mappings outside public API models until the
  contract phase explicitly removes them.
- Candidate lower-email uniqueness must be verified before backfill:

```sql
SELECT lower(email) AS email_key, count(*)
FROM candidate
GROUP BY lower(email)
HAVING count(*) > 1;
```

- Candidate-project uniqueness must be verified before backfill:

```sql
SELECT candidate_id, project_id, count(*)
FROM candidate_test_assignment
GROUP BY candidate_id, project_id
HAVING count(*) > 1;
```

- Every live candidate, employee, project, assignment, attempt, answer,
  violation, and audit record must have an approved source mapping or an
  explicit quarantine record. Silent NULL/default backfill is not accepted.

#### Explicit exclusions

The following live objects and fields are not part of this reconciliation:

- `tenants`, `subscription_plans`, `tenant_subscriptions`
- `users`, `tenant_memberships`, `roles.code`, `roles.tenant_id`
- `permissions`, `role_permissions`, `user_role_assignments`
- `otp_challenges`
- `platform_audit_log`
- `candidate_biometrics`, `face_embedding`
- `candidate_onboarding`
- `question_categories.tenant_id` and global-category sharing behavior
- coding-assessment and Judge0 tables

These exclusions may be retained in the live database until a separate migration
approval. They must not be silently dropped as part of the current application
baseline reconciliation.

### Read-only data validation queries

Run these queries before migration on the live database and after migration on
the rehearsal copy. Store source/destination totals and compare them in the
evidence package. The queries are diagnostic only and do not modify data.

#### Row counts and source/destination totals

```sql
SELECT 'candidate' AS source_table, count(*) AS row_count FROM candidate
UNION ALL
SELECT 'employee', count(*) FROM employee
UNION ALL
SELECT 'projects', count(*) FROM projects
UNION ALL
SELECT 'question_bank', count(*) FROM question_bank
UNION ALL
SELECT 'candidate_test_assignment', count(*) FROM candidate_test_assignment
UNION ALL
SELECT 'test_assigned_to_candidate', count(*) FROM test_assigned_to_candidate
UNION ALL
SELECT 'question_assigned_to_candidate', count(*) FROM question_assigned_to_candidate
UNION ALL
SELECT 'test_violation', count(*) FROM test_violation
UNION ALL
SELECT 'invitation_audit_log', count(*) FROM invitation_audit_log;
```

For each future ERD source row, require an approved destination mapping or an
explicit quarantine. Never treat unmapped rows as successfully migrated.

#### Foreign-key and orphan checks

```sql
SELECT 'candidate_employee' AS check_name, count(*) AS invalid_count
FROM candidate c
LEFT JOIN employee e ON e.id = c.employee_id
WHERE c.employee_id IS NOT NULL AND e.id IS NULL

UNION ALL
SELECT 'assignment_candidate', count(*)
FROM candidate_test_assignment a
LEFT JOIN candidate c ON c.id = a.candidate_id
WHERE c.id IS NULL

UNION ALL
SELECT 'assignment_project', count(*)
FROM candidate_test_assignment a
LEFT JOIN projects p ON p.id = a.project_id
WHERE a.project_id IS NOT NULL AND p.id IS NULL

UNION ALL
SELECT 'assignment_employee', count(*)
FROM candidate_test_assignment a
LEFT JOIN employee e ON e.id = a.invited_by_employee_id
WHERE a.invited_by_employee_id IS NOT NULL AND e.id IS NULL

UNION ALL
SELECT 'attempt_assignment', count(*)
FROM test_assigned_to_candidate t
LEFT JOIN candidate_test_assignment a ON a.id = t.assignment_id
WHERE a.id IS NULL

UNION ALL
SELECT 'answer_attempt', count(*)
FROM question_assigned_to_candidate q
LEFT JOIN test_assigned_to_candidate t ON t.id = q.test_attempt_id
WHERE t.id IS NULL

UNION ALL
SELECT 'answer_question', count(*)
FROM question_assigned_to_candidate q
LEFT JOIN question_bank b ON b.id = q.question_id
WHERE b.id IS NULL

UNION ALL
SELECT 'violation_attempt', count(*)
FROM test_violation v
LEFT JOIN test_assigned_to_candidate t ON t.id = v.test_attempt_id
WHERE t.id IS NULL

UNION ALL
SELECT 'audit_candidate', count(*)
FROM invitation_audit_log l
LEFT JOIN candidate c ON c.id = l.candidate_id
WHERE c.id IS NULL

UNION ALL
SELECT 'audit_assignment', count(*)
FROM invitation_audit_log l
LEFT JOIN candidate_test_assignment a ON a.id = l.assignment_id
WHERE l.assignment_id IS NOT NULL AND a.id IS NULL;
```

Candidate, project, employee, assignment, attempt, question, and audit
orphan counts must be zero.

#### Duplicate and uniqueness checks

Candidate emails in the live future-ERD schema:

```sql
SELECT lower(email) AS email_key, count(*) AS duplicate_count
FROM candidate
GROUP BY lower(email)
HAVING count(*) > 1;
```

Live employee emails and employee codes:

```sql
SELECT tenant_id, lower(email) AS email_key, count(*) AS duplicate_count
FROM employee
GROUP BY tenant_id, lower(email)
HAVING count(*) > 1;

SELECT tenant_id, employee_code, count(*) AS duplicate_count
FROM employee
GROUP BY tenant_id, employee_code
HAVING count(*) > 1;
```

Candidate-project assignment uniqueness:

```sql
SELECT candidate_id, project_id, count(*) AS duplicate_count
FROM candidate_test_assignment
WHERE project_id IS NOT NULL
GROUP BY candidate_id, project_id
HAVING count(*) > 1;
```

Assessment attempt uniqueness and assigned-question uniqueness:

```sql
SELECT assignment_id, attempt_number, count(*) AS duplicate_count
FROM test_assigned_to_candidate
GROUP BY assignment_id, attempt_number
HAVING count(*) > 1;

SELECT test_attempt_id, question_id, count(*) AS duplicate_count
FROM question_assigned_to_candidate
GROUP BY test_attempt_id, question_id
HAVING count(*) > 1;
```

All duplicate counts must be resolved. No duplicate should be silently merged.

#### Status and enum constraints

Candidate lifecycle values:

```sql
SELECT lifecycle_stage, count(*)
FROM candidate
GROUP BY lifecycle_stage
ORDER BY lifecycle_stage;
```

Assignment values:

```sql
SELECT status, count(*)
FROM candidate_test_assignment
GROUP BY status
ORDER BY status;
```

Attempt proctoring and outcome values:

```sql
SELECT proctoring_review_status, count(*)
FROM test_assigned_to_candidate
GROUP BY proctoring_review_status
ORDER BY proctoring_review_status;
```

Violation values:

```sql
SELECT violation_type, severity, count(*)
FROM test_violation
GROUP BY violation_type, severity
ORDER BY violation_type, severity;
```

Question values:

```sql
SELECT question_type, count(*)
FROM question_bank
GROUP BY question_type
ORDER BY question_type;
```

Every value must map to a documented current value or an explicit quarantine.
Live enum values `PENDING` and `EXPIRED` must not be silently treated as current
`INVITED` or `COMPLETED` values.

#### Candidate, assignment, and attempt integrity

```sql
SELECT
    (SELECT count(*) FROM candidate) AS candidate_count,
    (SELECT count(DISTINCT candidate_id) FROM candidate_test_assignment) AS assigned_candidate_count,
    (SELECT count(*) FROM candidate_test_assignment) AS assignment_count,
    (SELECT count(*) FROM test_assigned_to_candidate) AS attempt_count,
    (SELECT count(DISTINCT assignment_id) FROM test_assigned_to_candidate) AS attempted_assignment_count;
```

```sql
SELECT a.id AS assignment_id
FROM candidate_test_assignment a
LEFT JOIN test_assigned_to_candidate t ON t.assignment_id = a.id
WHERE t.attempt_number IS NOT NULL
LIMIT 1;
```

Validate one assignment per current attempt unless a future migration explicitly
adds multiple attempts. Any multiple-attempt live case requires quarantine or
product approval.

#### Question and answer integrity

```sql
SELECT
    (SELECT count(*) FROM question_bank) AS question_count,
    (SELECT count(*) FROM question_assigned_to_candidate) AS answer_count,
    (SELECT count(DISTINCT question_id) FROM question_assigned_to_candidate) AS answered_question_count;
```

```sql
SELECT q.test_attempt_id, q.question_id, count(*) AS mapping_count
FROM question_assigned_to_candidate q
JOIN test_assigned_to_candidate t ON t.id = q.test_attempt_id
GROUP BY q.test_attempt_id, q.question_id
HAVING count(*) > 1;
```

Validate marks and scores:

```sql
SELECT count(*)
FROM question_assigned_to_candidate
WHERE final_marks_awarded IS NOT NULL
  AND final_marks_awarded < 0;
```

Negative source marks should be quarantined or corrected according to an
approved grading rule.

#### Media and audit integrity

Candidate photo and resume fields are current application media references.
The live future-ERD schema should be inspected for their presence before
mapping; do not infer media data from candidate biometrics or tenant data.

```sql
SELECT table_name, column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = current_schema()
  AND table_name = 'candidate'
  AND column_name IN (
      'candidate_photo',
      'photo',
      'resume',
      'candidate_resume'
  )
ORDER BY column_name;
```

Candidate biometrics must not be treated as candidate media. Only confirmed
photo/resume reference columns may participate in media backfill.

Invitation audit row coverage:

```sql
SELECT
    (SELECT count(*) FROM invitation_audit_log) AS audit_count,
    (SELECT count(DISTINCT candidate_id) FROM invitation_audit_log) AS audited_candidate_count,
    (SELECT count(DISTINCT assignment_id) FROM invitation_audit_log
     WHERE assignment_id IS NOT NULL) AS audited_assignment_count;
```

Audit event validation:

```sql
SELECT event_type, count(*)
FROM invitation_audit_log
GROUP BY event_type
ORDER BY event_type;
```

Audit mappings must preserve source candidate IDs, assignment IDs, timestamps,
and event meaning. Do not discard audit details merely because a future event
enum differs from a current status column.

### Known high-risk identities

- `candidate.id` / `candidate.cid`
- `test_assigned_to_candidate.id` /
  `test_assigned_to_candidate.test_id`
- `question_assigned_to_candidate.test_attempt_id` /
  `question_assigned_to_candidate.test_id`
- UUID `question_bank.id` / integer `question_bank.id`
- Assignment invitation columns and statuses
- Candidate and employee names
- Project-category category relation
- Violation enum/severity representation
- Invitation audit event representation

### Rollback

The reconciliation must keep source rows and compatibility mappings until the
application cutover window closes. Rolling back an identity migration must
restore future IDs and source data, not only drop newly added columns.

### Cutover and rollback gates

Cutover is not authorized by database migration success alone. The
reconciliation owner must approve each gate in writing before proceeding.

#### Gate 1: Read-only backup and freeze

- Confirm an encrypted, restorable backup exists for the live database.
- Record row counts, current migration state, database version, and application
  release identifier.
- Verify the backup against an isolated restore.
- Freeze destructive data maintenance and record whether new writes are allowed
  during migration.
- **Stop condition:** no restorable backup, no complete row counts, or no
  written data-freeze decision.

#### Gate 2: Migration rehearsal

- Apply expand/backfill migrations to an isolated copy of the live database.
- Confirm that every candidate, employee, assignment, attempt, answer,
  violation, and audit record maps once where a current-row mapping is
  required.
- Confirm no candidate email or candidate-project assignment ambiguity remains.
- Run the smallest relevant API, export, media, and database smoke checks.
- **Stop condition:** mapping ambiguity, lost source references, failed
  constraints, or failed application smoke checks.

#### Gate 3: Validation before cutover

- Compare source and destination row counts and referential integrity.
- Verify all current foreign keys resolve.
- Verify candidate IDs, test attempt IDs, question IDs, assignment IDs,
  invitation IDs, and audit relationships.
- Verify current status values satisfy all check constraints.
- Verify no new current application data was created outside the compatibility
  mapping during rehearsal.
- **Stop condition:** any unresolved row, orphan, duplicate, or status mismatch.

#### Gate 4: Application cutover

- Stop or pause writes if the migration cannot be run with concurrent traffic.
- Apply the validated contract and cutover migrations.
- Point the application to the migrated database only after a final restore
  and migration-state check.
- Keep source future-ERD tables or source-ID compatibility mappings available
  for the approved observation window.
- Run health, OpenAPI, authentication, candidate lookup, assignment, assessment,
  answer, violation, export, and media smoke checks.
- **Stop condition:** health failure, authentication failure, lost
  relationships, failed API contract checks, or unexpected write failures.

#### Gate 5: Observation

- Observe the application for at least one approved business cycle or one
  deployment-defined observation window.
- Monitor database errors, API 5xx responses, migration constraints, candidate
  lookup failures, assessment progress, exports, and media access.
- Verify no cross-record writes use stale source IDs.
- **Stop condition:** a correctness, availability, or data-preservation incident
  requires rollback or a targeted corrective migration.

#### Gate 6: Rollback approval

Rollback is permitted during the approved cutover/observation window if:

- source data and compatibility mappings remain intact;
- the application can read/write both source and compatibility identifiers;
- backups and source-identity mappings have not been removed or overwritten;
- the rollback process is versioned and reheated on the migration copy.

Rollback must restore:

- source future-ERD rows;
- source IDs and foreign-key relationships;
- pre-cutover application configuration;
- pre-cutover migration metadata;
- candidate, assignment, attempt, answer, violation, audit, and media references.

Do not perform `DROP TABLE`, tenant cleanup, biometric-table cleanup,
`TRUNCATE`, or destructive rollback steps unless separately approved. If the
mapping cannot prove exact identity restoration, stop and preserve the database
for manual recovery.

#### Gate 7: Contract completion

Obsolete future-ERD columns or tables may be considered for removal only after:

- all application cutover checks pass;
- the observation window closes successfully;
- the rollback window is documented closed;
- source data and source-ID mapping requirements are satisfied;
- a separate written decision approves decommissioning each object.

Tenant, RBAC/OTP, subscription, candidate onboarding, persistent biometric,
and coding-assessment objects remain outside contract completion unless a
separate migration approval explicitly covers them.

### Current decision

At the time of comparison, the live database is not an approved migration
source for structural changes to the current application. Documentation-only
status is current: tenant/RBAC/OTP, subscriptions, persistent biometrics,
candidate onboarding, and coding assessment remain outside this reconciliation
baseline until separately requested and approved.
