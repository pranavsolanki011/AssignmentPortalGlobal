# Backend Engineering Skills and Practices

This is the project-specific backend practice guide. It is not an executable
Copilot Skill package; it describes how contributors and coding agents should
approach backend work. The maintained application facts and decisions are in
[context.md](context.md), and agent coordination is in
[harness.md](harness.md).

## 1. Architecture skill

Use a **modular monolith with Clean Architecture**, applying
**Ports and Adapters (Hexagonal Architecture)** to persistence and external
integrations. This is the chosen target pattern; it is not strict MVC.

Within a module, use only the layers required by its complexity:

- **API:** FastAPI routers, dependency wiring, Pydantic request/response
  schemas, HTTP status and serialization.
- **Application:** focused commands, queries, and use cases; transaction
  boundaries and orchestration.
- **Domain:** business invariants, policies, and domain-level errors/types.
- **Infrastructure:** SQLAlchemy repositories, GCS/SMTP adapters, and future
  external-provider implementations.

Expected dependency direction:

```text
API -> Application -> Domain
Infrastructure -> Domain interfaces
Application wiring -> Infrastructure implementations
```

Do not put SQLAlchemy queries, provider SDK calls, or business workflows in
route handlers. Avoid adding a repository/interface layer where it provides no
useful boundary.

## 2. Module-boundary skill

Keep related business capabilities together and establish one owner for each
model and use case. Current package names and responsibilities are described
in [context.md](context.md); the proposed target domains are tenancy,
identity/access, organization, candidate lifecycle, question bank, assessment,
proctoring, and future coding assessment.

- A module may call another module through a stable application-level
  interface; it should not import that module's route or private repository.
- Shared infrastructure must remain domain-neutral. Candidate-specific email
  workflow, assessment policy, or tenant entitlement rules do not belong in a
  generic `shared` package.
- Split a long file by cohesive responsibility/use case. Do not create a file
  per trivial function merely to reduce line count.
- Keep model relationships, foreign keys, serialization, and migrations
  consistent when moving code between packages.

## 3. FastAPI and API-contract skill

- Treat existing endpoint paths, response envelopes, status codes, and
  authorization behavior as contracts while refactoring.
- Keep handlers focused on validation/dependency acquisition, invoking a use
  case, and mapping its result to HTTP.
- Use typed request/response schemas and explicit errors. Do not convert errors
  to success-shaped defaults or silently swallow failures.
- Add or change API behavior only with relevant tests and documentation.

## 4. Persistence and migration skill

- Use the existing SQLAlchemy session and Alembic migration workflow.
- Make transaction ownership explicit in the application use case.
- Keep schema changes in forward-only Alembic migrations; do not edit old
  migration history or rely on production `create_all()`/startup SQL for
  migrations.
- For tenant-owned data, scope reads and writes by server-derived tenant
  context. Do not treat a client-provided tenant ID as authorization.
- For data-model migrations, plan backfill, validation, uniqueness, rollback,
  and compatibility before dropping or converting existing fields/IDs.
- Register every new ORM model with Alembic metadata.

## 5. Identity, tenancy, and authorization skill

- The current deployment is one organization; the target is tenant-ready.
  Bootstrap existing rows into one tenant before applying tenant constraints.
- Organization users cannot belong to multiple tenants under the confirmed
  requirement. Candidates are separate from organization users.
- Resolve organization-user tenant context from their authenticated membership.
  Resolve candidate-token flows through the candidate/assignment.
- Centralize role/permission and subscription-entitlement decisions in
  application/domain policy, not duplicated route checks.
- Add negative tests proving cross-tenant access is rejected for APIs, exports,
  media, background tasks, and token-based candidate flows.

## 6. External-integration skill

- Use narrow ports and replaceable adapters for storage, email, and future code
  execution providers.
- Do not add a live Judge0 dependency until the coding-assessment phase is
  approved. For that future phase, keep job state durable and test application
  logic with a fake execution provider.
- Do not add a queue, worker, or service dependency without confirming the
  deployment/runtime approach.
- Keep secrets in environment/secret-management configuration; never put them
  in code, logs, tests, or documentation.

## 7. Biometrics and media skill

- Current face verification computes embeddings in memory and does not persist
  them. Candidate photos are persisted; webcam captures are written temporarily
  and cleaned up after comparison.
- Before storing biometric embeddings, define consent, purpose, access,
  model/version metadata, retention, and deletion. Confirm vector-storage
  technology and validate model/threshold behavior.
- Do not treat temporary-file cleanup as a complete media-retention policy.
- Keep media access tenant/candidate scoped as tenant support is introduced.

## 8. Testing and quality skill

- Establish characterization tests before refactoring existing flows.
- Add focused unit tests for business rules and integration tests for database,
  migrations, and API boundaries.
- Test edge cases and failure behavior, not only the happy path. Verify that
  tenant boundaries, authorization, idempotency, and data preservation hold.
- Run the smallest relevant test/lint/type-check command, then broaden when
  results indicate shared impact.
- Update [context.md](context.md) in the same change when facts, APIs, schema,
  behavior, dependencies, decisions, or validation instructions change.

## 9. Python-specific tool skills

When available and relevant in the coding environment, use the appropriate
Python tool skill for fact-grounded coding, type inference, refactoring, or
type annotations. Do not claim a tool skill was used if it was not available
or invoked. Tool output and repository facts are evidence; they do not override
the architecture or user decisions documented in [context.md](context.md).
