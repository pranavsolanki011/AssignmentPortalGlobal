# Backend Application Context

This is the maintained technical context for the Assignment Portal backend. It
records the current implementation separately from the approved target
architecture so that future work does not mistake a target requirement for a
deployed feature.

> **Maintenance requirement:** update this file in the same change whenever
> backend behavior, APIs, data models, migrations, configuration, integrations,
> security/authentication, deployment, tests, or agreed product decisions change.
> Review the checklist at the end of this file before completing a backend
> change.

Last reviewed: 2026-12-23.

Companion guidance: [engineering skills](skills.md), [multi-agent
harness](harness.md), and backend-specific [agent instructions](AGENTS.md).

## 1. Product and current status

The backend is a Python/FastAPI application for an assessment and candidate
onboarding portal. It serves the React frontend in the repository and exposes
employee/admin workflows, candidate registration and invitations, question
management, online assessments, proctoring features, manual review, and results.

The current application serves **one organization**. The final approved target
architecture is the tenant-aware Global SaaS schema in
[artifacts/schema.sql](../../artifacts/schema.sql). Tenant isolation, tenant
subscriptions, the new RBAC/OTP model, candidate onboarding records, persistent
biometrics, and coding assessment remain **not implemented in the current
runtime**; approving the target schema does not imply these features are
already deployed.

The current implementation is a basic **layered Router–Service–ORM Model
architecture**. It is not strict MVC: FastAPI routers are the HTTP/controller
layer, Pydantic schemas are transport DTOs, SQLAlchemy models represent
persistence, and there are no server-rendered views. Business logic and
database access are not consistently separated yet.

The target implementation pattern is a **modular monolith using Clean
Architecture, with Ports and Adapters (Hexagonal Architecture) at external
boundaries**. Keep one deployable backend and database, organize code by
business capability, and apply layers inside each module:

`API/router -> application use case -> domain policy -> repository/port ->
infrastructure adapter`

FastAPI, SQLAlchemy, GCS, SMTP, and future Judge0 integrations are outer-layer
details. The domain/application core should depend on small interfaces rather
than those frameworks or vendors. This is a practical layered implementation
of Clean Architecture, not an instruction to add boilerplate abstractions to
every function. Microservices are not a current requirement.

## 2. Runtime and entry points

- [main.py](../main.py) exposes the ASGI application as `main:app`.
- Local startup instructions are in the repository [README](../../README.md);
  from `backend/`, the documented command is `uvicorn main:app --reload --port
  8000`.
- [Dockerfile](../Dockerfile) starts Uvicorn on the configured port (default 8000).
- [docker-compose.yml](../../docker-compose.yml) runs backend and frontend
  containers on one Docker network.
- `/` is a basic running message; `/health` returns a basic health status.
- `/uploads/{object_path:path}` serves media after trying GCS and then local
  media storage.

The FastAPI lifespan currently:

1. Calls SQLAlchemy `Base.metadata.create_all`.
2. Attempts a direct `ALTER TABLE project_categories ... ADD COLUMN IF NOT
   EXISTS weightage` and prints an error rather than failing startup.
3. Seeds configured departments, roles, programmes, and projects.
4. Leaves eager InsightFace initialization commented out.

Alembic migrations also exist. Avoid adding more ad hoc schema changes to
startup; planned schema evolution should use reviewed, forward-only Alembic
migrations. The migration environment imports the existing ORM model modules
to populate `Base.metadata`; new model modules must also be registered there (or
through a deliberate model-registration mechanism).

## 3. Current API modules

Routers are imported and included directly by [main.py](../main.py). Existing
prefixes are part of the current frontend/API contract; preserve them while
modularizing unless an API migration is explicitly approved.

| Current package | Prefix | Current responsibility |
| --- | --- | --- |
| [modules/auth/](../modules/auth/) | `/auth` | Employee and candidate login; employee registration/list/export; password reset and recovery; department details; initial admin registration. |
| [modules/onboarding/](../modules/onboarding/) | `/onboarding` | Candidate registration and bulk invitations; candidate test links; candidate logs, audit, queued-email recovery, transfers, and deletion. |
| [modules/admin_questionaire/](../modules/admin_questionaire/) | `/admin` | Question-bank CRUD/export and dropdowns; programme, project, project-category, and weightage administration. The package name is misspelled in the current repository and should not be renamed casually because it is imported in several places. |
| [modules/hat/](../modules/hat/) | `/hat` | Candidate face check; test configuration/questions/answers/completion; violations; test-video upload/playback; results and result exports. |
| [modules/verification/](../modules/verification/) | `/verification` | Pending review, candidate answers, human marking, batch marking, and pending counts. |

`main.py` also owns the root, health, and media-serving routes. HTTP handlers
often call functions from a module-level `services.py` and use the shared
`generic_json_body` response helper.

## 4. Current data ownership

The SQLAlchemy models are split across current feature packages:

- [modules/auth/models.py](../modules/auth/models.py): `Department`, `Role`,
  `Programme`, `Project`, `ProjectCategory`, and `Employee`. `Employee`
  currently contains login fields as well as department, programme, project,
  role, and manager relationships.
- [modules/onboarding/models.py](../modules/onboarding/models.py): `Candidate`,
  `CandidateTestAssignment`, and `InvitationAuditLog`. Candidate registration
  and invitation/test status are currently represented partly on `Candidate`
  and partly in assignment rows.
- [modules/admin_questionaire/models.py](../modules/admin_questionaire/models.py):
  `QuestionBank`. Questions refer to programme/project and store category as a
  string.
- [modules/hat/models.py](../modules/hat/models.py): `TestAssignedToCandidate`,
  `QuestionAssignedToCandidate`, and `TestViolation`.

Important current relationships:

- An employee belongs to a department and may be scoped to a programme/project;
  employees may also have a parent employee.
- A candidate is associated with an employee, programme, and optional project.
- A candidate may have test assignments, each with a unique test token and a
  programme/project scope.
- An assessment attempt points to a candidate and may point to an assignment,
  programme, and project. Its question-assignment rows reference question-bank
  rows.
- Violations reference an assessment attempt.
- ORM relationships cross current package boundaries. Moving Python files does
  not remove these database and import dependencies; preserve table names,
  foreign keys, and Alembic history during structural refactoring.

## 5. Existing module size and coupling

The current source is organized by feature, but several files combine multiple
responsibilities:

- [modules/onboarding/services.py](../modules/onboarding/services.py) is about
  2,443 lines and includes registration, invitations, candidate records,
  assignment operations, logs, email recovery, media, and transfers.
- [modules/hat/services.py](../modules/hat/services.py) is about 1,648 lines and
  combines assessment delivery, face verification, proctoring, video handling,
  and reporting.
- [modules/admin_questionaire/routes.py](../modules/admin_questionaire/routes.py)
  is about 735 lines and handles both question operations and organization/
  project configuration.
- [modules/onboarding/routes.py](../modules/onboarding/routes.py) is about 567
  lines; [modules/hat/routes.py](../modules/hat/routes.py) is about 498 lines.
- [shared/utils.py](../shared/utils.py) is about 639 lines and contains email
  behavior that imports the onboarding `Candidate` model, so it is not wholly
  domain-neutral.
- `verification` imports onboarding and HAT models/services; HAT imports
  onboarding services and models, question-bank models, and organization
  models. This coupling should be reduced through explicit use-case interfaces
  and stable module APIs rather than broad rewrites.

These are reasons to split by cohesive use case and domain ownership, not to
create a file for every function.

## 6. Shared infrastructure and configuration

### Database and migrations

- [core/database.py](../core/database.py) defines the SQLAlchemy `Base`, engine,
  `SessionLocal`, and `get_db` dependency.
- In production, the engine uses the Google Cloud SQL Python Connector and
  `pg8000`; other environments use `DATABASE_URL`.
- [alembic/](../alembic/) contains the migration environment and version history.
  Keep migrations forward-compatible and data-preserving. Do not edit old
  migration history to represent new changes.

### Settings

- [core/config.py](../core/config.py) uses Pydantic Settings and reads `.env`.
- Settings cover database/cloud SQL, JWT, SMTP, frontend base URLs, and GCS
  bucket/prefix configuration.
- Do not copy secret values into this document, source code, logs, or examples.

### Authentication

- [core/security.py](../core/security.py) handles bcrypt password hashes, JWT
  creation/validation, and token dependencies.
- A custom OAuth2 bearer dependency checks `x-app-authorization` before the
  standard `Authorization` header to accommodate the frontend proxy.
- [modules/auth/utils.py](../modules/auth/utils.py) contains employee-specific
  authentication dependencies.
- Current JWT authorization is not the ERD's permission-table/scoped-role
  design. Do not claim that fine-grained RBAC or OTP is already available.

### Media storage

- [core/gcs.py](../core/gcs.py) provides GCS and local-filesystem operations.
- GCS is enabled only in production when a bucket is configured; otherwise
  uploads use the local media directory.
- [core/config.py](../core/config.py) configures photo, resume, and test-video
  prefixes. Candidate photos and resumes are persisted as media references;
  test-video handling is in HAT services.
- Storage access should be placed behind an application-facing adapter as the
  modules are refactored. Tenant-aware object keys and authorization must be
  designed before enabling multiple tenants.

### Email and background work

- Email delivery is implemented in [shared/utils.py](../shared/utils.py).
- Local environment sends no email; testing can use SMTP overrides; testing
  and production honor `EMAIL_SENDING_ENABLED`.
- Candidate/employee email tasks use FastAPI background tasks in current
  workflows. No general durable queue/worker is configured by the current
  backend.

### Shared code

- [shared/constants.py](../shared/constants.py) contains response/message
  constants.
- [shared/enums.py](../shared/enums.py) contains current department, role,
  programme, project, question type/difficulty/category enums.
- [shared/global_variables.py](../shared/global_variables.py) contains the
  generic JSON response helper.
- Keep shared packages limited to code genuinely reusable across domains;
  business-specific behavior belongs to its owning module.

## 7. Face verification and biometric data: verified current behavior

Face-verification code is in [modules/hat/utils.py](../modules/hat/utils.py) and
[modules/hat/services.py](../modules/hat/services.py):

- The default strategy uses InsightFace `FaceAnalysis` with model pack
  `buffalo_s` and compares cosine similarity; the current threshold is `0.4`.
- An alternate DeepFace/ArcFace strategy exists.
- The current code derives embeddings for comparison in memory and does **not**
  persist them in a biometric table.
- Candidate registration stores the registered candidate photo via
  [modules/onboarding/services.py](../modules/onboarding/services.py), using GCS
  or local storage. Face verification downloads/resolves that image and writes
  the webcam capture to a temporary file; temporary files are cleaned up after
  verification.
- Candidate deletion attempts to remove the registered photo and resume.
- No biometric consent record, embedding model/version metadata, embedding
  retention schedule, or scheduled media-retention job was found.
- No pgvector dependency or configured vector-storage path was found in
  [requirement.txt](../requirement.txt).
- The InsightFace implementation uses `buffalo_s`, while a nearby explanatory
  comment refers to `buffalo_l`; treat the model/threshold pairing as something
  to validate, not as a verified production accuracy guarantee.

The proposed ERD introduces `candidate_biometrics` with a vector embedding.
Before persisting biometric vectors, the product must define consent, purpose,
access, model-version tracking, retention, and deletion behavior. The current
compute-and-discard approach is the safe baseline until that policy and storage
choice are approved. Do not silently add persistent embeddings as a side effect
of modularization.

## 8. Testing and development status

- There are no automated test modules under [tests/](../tests/) in the current
  backend inventory; that directory currently contains media/upload assets.
- [test_db.py](../test_db.py) is a small database inspection script, not an
  automated test suite.
- Establish characterization tests before moving existing service behavior.
  Add focused unit tests for business rules and integration tests for database,
  API, and migration behavior.
- Multi-tenant tests must verify that a user/candidate cannot read or mutate
  another tenant's rows, including through exports, background tasks, media
  paths, and assessment tokens.
- Coding/Judge0 tests should use a fake execution adapter; normal tests should
  not require a live Judge0 service.

## 9. Target ERD requirements and agreed context

The user confirmed on 2026-12-23 that
[artifacts/schema.sql](../../artifacts/schema.sql) is the final approved
database architecture for the Global SaaS application and that the application
will be revamped to follow it. The related
[ERD diagram](<../../artifacts/erd_detailed_with_coding.svg>) documents the
same target. This approval supersedes earlier wording that described the ERD as
an unconfirmed proposal, but does not mean the target tables or behaviors are
implemented in the legacy runtime.

ST-07 database artifacts are maintained under
[artifacts/database_dump/](../../artifacts/database_dump/). The target schema
and synthetic fixture seed were validated on PostgreSQL 13.23; the full
custom-format archive was restored into a fresh PostgreSQL 13.23 database.
The verification report records table counts, schema objects, and relationship
checks. Fixture user password fields use a login password `Test@1234` sentinel.
These artifacts are target-schema development fixtures, not a backup of the
live application database.

The diagram includes:

- **Platform control plane:** tenants, subscription plans, tenant
  subscriptions, and platform audit events.
- **Identity/RBAC/OTP:** users, tenant memberships, roles, permissions,
  role-permission mappings, scoped user-role assignments, and OTP challenges.
- **Organization/question bank:** departments, employees, programmes, projects,
  project categories, question categories, and questions.
- **Candidate pipeline:** candidates, test assignments, onboarding records,
  invitation audit history, biometrics, assessment attempts, assigned questions,
  violations, and proctoring events.
- **Coding assessment:** coding problems, languages, supported languages, test
  cases, submissions, test-case executions, and judge jobs.

Confirmed product context:

- The current product contains one organization. Create one initial tenant and
  backfill existing organization-owned rows to it.
- An organization user cannot belong to multiple tenants. The target model may
  retain memberships for clear tenant ownership, but enforce at most one active
  membership per user for this product.
- Candidates are candidate records, not organization `users`. Candidate OTP
  must refer to a candidate identity; do not create organization user accounts
  for candidates as an implementation shortcut.
- Judge0 and its durable execution worker are future work. Keep the module
  boundary in the design; do not add a live Judge0 dependency to current
  assessment workflows.
- The answer about global questions was “yes” to a question with two possible
  interpretations. It is not yet clear whether tenants may directly use the
  global bank or must copy questions. Proposed default: tenant use is read-only
  and platform admins own edits; tenant copies become tenant-owned records.
  Confirm this before implementing the question-sharing rules.

## 10. Proposed module boundaries and implementation pattern

The recommended target is eight business modules, with shared platform
infrastructure outside them:

| Proposed module | Primary ownership |
| --- | --- |
| `tenant_control` | Tenants, plans, subscriptions, entitlement policy, platform audit. |
| `identity_access` | Users, memberships, roles, permissions, scoped role assignments, OTP, authentication. |
| `organization` | Employee organization profile, departments, programmes, projects, reporting hierarchy. |
| `candidate_lifecycle` | Candidate records, invitations/assignments, registration, onboarding, invitation history. |
| `question_bank` | Questions, question categories, project/category weighting, authoring rules. |
| `assessment` | Assessment attempts, assigned questions/answers, completion, grading, results and reports. |
| `proctoring` | Face verification, biometric records, violations, proctoring events, test media. |
| `coding_assessment` (future) | Coding problems, languages, test cases, submissions, executions, Judge0 adapter and job lifecycle. |

Shared infrastructure should own settings, database/session construction,
logging/observability, common API error/response handling, storage adapters,
email delivery, and future queue/worker wiring. It should not own candidate-,
assessment-, or organization-specific business rules.

Inside each business module, follow the target Clean Architecture /
Ports-and-Adapters pattern where it adds value:

```text
modules/<module>/
  main.py                 # Optional module-owned FastAPI composition/app only when needed
  core/                   # Module-local configuration and framework integration
  routers/                # Thin HTTP controllers
  services/
    interfaces/           # Narrow service contracts
    <use_case>_impl.py    # Application orchestration and business workflows
  repositories/
    interfaces/           # Narrow persistence contracts when useful
    <entity>_repository.py
  schemas/                # Pydantic transport DTOs
  models/                 # SQLAlchemy persistence models
  domain/                 # Optional domain policies and domain types
  tests/                  # Module unit and integration tests
```

Keep routes thin, separate query and command responsibilities where useful,
depend on narrow interfaces at external/database boundaries, and avoid
unnecessary abstraction for simple code. New modules should expose stable
application interfaces; other modules should not import their internal
repositories or route code.

This structure is a long-term implementation convention, not a requirement to
create empty folders or interfaces for trivial modules. `main.py` belongs only
at the deployable application root unless a module is later intentionally
packaged as an independently deployable FastAPI application. Do not introduce
that deployment boundary during this refactor.

### Required module structure and dependency rules

Every refactored feature module should adopt the following responsibilities:

- `routers/`: FastAPI route functions only; acquire dependencies, invoke a
  service, and map results/errors to HTTP.
- `services/interfaces/`: service ports expressed with a protocol or abstract
  base class. A broad service interface should be split when independent use
  cases have different dependencies.
- `services/`: application orchestration and business workflows. SQLAlchemy
  session and provider details belong behind repository or adapter ports.
- `repositories/`: persistence implementations and repository ports for actual
  data access. Cross-module queries must use stable public module APIs rather
  than private repositories.
- `schemas/`: Pydantic request and response DTOs. Existing frontend response
  shapes remain compatibility contracts.
- `models/`: SQLAlchemy table classes. Keep existing table names and foreign
  keys unless a separately reviewed migration explicitly changes them.
- `domain/`: module-specific invariants and policies; add it only where rules
  require independent testing or clearer ownership.
- `core/`: module-local integration/configuration. Shared database, JWT,
  storage, settings, and logging infrastructure remains in the application
  `core/` package.
- `tests/`: characterization, unit, API, and repository tests owned by the
  module.

Dependencies point inward through ports:

```text
routers -> services -> domain
        -> repository interfaces

repositories/adapters -> repository/service interfaces
models -> shared database Base
```

Framework and provider imports must stay at the outer boundary. Domain and
application code must not import FastAPI, SQLAlchemy table classes, GCS,
SMTP, or Judge0 SDKs directly.

The implementation plan is maintained in
[implementation-plan.md](implementation-plan.md). It is the maintained refactor
roadmap, not evidence that the target structure or new ERD features are already
implemented.

## 11. Tenant and subscription implementation guidance

### Tenant context

- Initially provision one tenant and backfill existing data.
- For organization users, resolve tenant scope from the authenticated user's
  server-side membership and include the resolved tenant in the issued
  identity context.
- Do not accept a client-supplied tenant ID as authorization. Candidate/token
  endpoints should resolve the tenant through the candidate/assignment.
- Add tenant ownership consistently to tenant-owned rows, or prove and enforce
  ownership through relational constraints and scoped repository queries.
  The ERD does not show `tenant_id` on every child table, so this needs an
  explicit schema decision.
- Add tenant-scoped uniqueness (for example, tenant plus organization name or
  candidate email) only after checking existing data for collisions.

### Subscription policy recommendation — proposed, not yet approved

Keep tenant operational status separate from subscription status. Recommended
behavior:

1. Active/trial tenants have normal entitlements.
2. A configurable payment grace period allows normal use and notifies tenant
   administrators. Seven days is a possible initial default, not a hard-coded
   requirement.
3. After grace, block new billable actions and new assessment starts.
4. Allow already-started assessments to finish and submit. Consider a separate
   configurable run-off window for already-issued, not-yet-started invitations.
5. Keep login, history, results, and exports available in read-only mode; do not
   delete tenant data or candidate media because of non-payment.
6. Cancellation at period-end should continue through the paid-through date.
   Immediate suspension should be a separate, audited administrative action.
7. Reactivation should restore entitlements without losing progress.

The grace period, invitation run-off, data retention, and treatment of
administrative suspension need product approval. Enforce entitlements centrally
in application use cases, including background jobs; do not scatter checks
through route handlers.

## 12. Migration and compatibility principles

- Keep current API routes and response shapes working during the initial
  modularization; frontend callers depend on them.
- Use forward-only Alembic migrations. Prefer an expand/backfill/validate/
  constrain rollout over destructive renames or drops.
- Preserve existing table names, IDs, foreign-key behavior, candidate records,
  attempts, question assignments, and audit history unless a separately
  approved migration specifies otherwise.
- Map current `Employee` authentication data into the future identity model
  deliberately; do not remove legacy credential fields until backfill,
  compatibility, and rollback behavior have been verified.
- Treat conversion of current integer question IDs to ERD UUIDs as a data/API
  compatibility decision, not a mechanical ORM refactor.
- Register every new ORM model with Alembic metadata and test migrations
  against a representative database snapshot before deployment.
- Avoid running `create_all()` or direct schema alterations as a substitute for
  migrations in production startup.

## 13. SOLID and backend change conventions

- **Single responsibility:** each route, use case, repository, and adapter has
  one coherent reason to change. Split large services by business capability.
- **Open/closed:** add providers through adapters (for example, future Judge0
  implementations) rather than embedding provider-specific code throughout
  assessment use cases.
- **Liskov substitution:** implementations of a port must preserve its
  documented behavior and error semantics.
- **Interface segregation:** define small interfaces around actual needs
  (question lookup, candidate storage, code execution), not one broad generic
  repository for every model.
- **Dependency inversion:** application/domain policy should not directly
  depend on FastAPI, SQLAlchemy sessions, GCS clients, SMTP, or Judge0 SDKs.
- Keep transaction boundaries explicit in application use cases. Keep HTTP
  serialization and status mapping in the API layer.
- Preserve existing behavior during refactors; intentional API or business
  behavior changes must be documented and tested.

## 14. Required context.md update checklist

Tool-discovery entrypoints are kept as short pointers at the repository root
and in `backend/`; all full backend guidance remains in this `context/`
directory. See [harness.md](harness.md) for the supported entrypoints and
discovery limits.

Before completing any backend change, update the relevant sections above in the
same change:

- [ ] New, removed, or changed API route, request/response, authentication, or
      authorization behavior.
- [ ] New or changed model/table, relationship, invariant, index, or migration.
- [ ] Module ownership, package structure, dependency direction, or major file
      responsibility changes.
- [ ] New setting, dependency, external integration, storage behavior, worker,
      deployment, or operational command.
- [ ] Changed candidate, assessment, proctoring, question-sharing, tenant, OTP,
      biometric, or subscription policy.
- [ ] Updated tests, known limitations, or validation instructions.
- [ ] Rechecked that statements labeled “current,” “confirmed,” and “proposed”
      still describe their correct status.

## 15. Modular implementation status

- The current modules are still organized in the legacy
  `routes.py`/`services.py`/`models.py`/`schemas.py` layout.
- The final Global SaaS schema is defined in `artifacts/schema.sql`; the
  legacy runtime has not yet been revamped to use it. ST-07's PostgreSQL 13.23
  schema/data/full-dump artifacts and verification are documented under
  `artifacts/database_dump/`.
- The target structure is a staged rollout under `backend/modules/<module>/`,
  using `routers/`, `services/interfaces/`, `services/`, `repositories/`,
  `schemas/`, `models/`, and optional `domain/` and `tests/` directories.
- Existing API prefixes, response envelopes, table names, and Alembic history
  remain compatibility constraints.
- Tenant control, identity/RBAC/OTP, persistent biometrics, and live
  Judge0/coding assessment are future work and must not be added merely as
  structural refactor side effects.
