# Backend Multi-Agent Harness

This document defines how to coordinate substantial backend work with multiple
agents while preserving one consistent architecture, shared context, and
reviewable changes. It is a workflow guide, not a requirement to use agents for
every small task.

## 0. Tool auto-discovery

All authoritative backend guidance stays in this directory:

- [AGENTS.md](AGENTS.md)
- [context.md](context.md)
- [skills.md](skills.md)
- [harness.md](harness.md)

Small loader files point coding tools to these documents:

- Repository root `AGENTS.md` points to `backend/AGENTS.md`.
- `backend/AGENTS.md` points to this directory's four canonical documents.
- Repository root `CLAUDE.md` imports the canonical documents into Claude Code.
- `.github/copilot-instructions.md` tells GitHub Copilot to read them for
  backend tasks.
- AGENTS-compatible tools and Antigravity discover the root or backend
  `AGENTS.md`, depending on the workspace root.

There is no universal convention for every coding tool. When adding a tool,
verify its official instruction-file discovery convention and add only a
loader that points to the canonical documents here. Do not copy the full
guidance into tool-specific files. When an entrypoint changes, update this
section in the same change.

## 1. Roles

- **Coordinator (primary agent):** owns the task plan, context distribution,
  dependency boundaries, integration, final validation, and context-document
  updates.
- **Explore/research agent:** read-only investigation of a bounded area;
  returns file paths, current behavior, dependency risks, and evidence.
- **Implementation agent:** changes one bounded feature or file set with an
  explicit owner scope and test expectations.
- **Test/review agent:** adds tests for a separately owned area or reviews
  changes read-only. Review feedback is not a substitute for running tests.

Use the smallest number of agents that provides real parallel progress. Keep
work direct for simple changes. Delegate only independent tasks with a clear
stop condition; never split one continuous trace into agents just to increase
agent count.

## 2. Required context package for every agent

Do not assume a delegated agent can see the full conversation, prior agent
messages, or unstated user decisions. Each task prompt must explicitly include:

1. **User goal and acceptance criteria.**
2. **Architecture decision:** modular monolith; Clean Architecture inside
   domain modules; Ports and Adapters at persistence/external boundaries; not
   strict MVC.
3. **Relevant current-state facts:** existing module/API/model behavior and
   exact source paths to inspect.
4. **Confirmed user decisions:** one current organization; no organization
   user belongs to multiple tenants; candidates are not organization users;
   Judge0 is future work.
5. **Unconfirmed/proposed decisions:** identify ambiguities instead of
   presenting defaults as approved—especially global-question sharing,
   biometric storage/retention, subscription grace/run-off policy, and tenant
   ownership of child records.
6. **Invariants and non-goals:** preserve existing route contracts, data,
   migration history, and unrelated work; specify what must not be changed.
7. **Owned files and interfaces:** list exact files/modules the agent may edit
   and which files are shared or owned by the coordinator.
8. **Validation:** exact focused tests/checks expected and required context
   documentation updates.
9. **Deliverable and stop condition:** code/test changes or a bounded report,
   known risks, and no unrelated cleanup.

For small work, link to the relevant sections of [context.md](context.md) and include the
relevant facts inline. For cross-cutting schema/auth/tenancy work, provide the
whole `context.md` content or an equivalent complete context bundle in the
agent prompt; a bare instruction to “read the docs” is not sufficient.

## 3. Copyable task prompt template

```text
Task:
<Specific objective and acceptance criteria>

Architecture:
This backend is a modular monolith. Follow Clean Architecture within the
module and Ports and Adapters at infrastructure boundaries; this is not strict
MVC. Keep routes thin and preserve existing API behavior unless explicitly
requested.

Current-state context:
<Relevant facts copied from backend/context/context.md>
<Relevant source files and observed behavior>

Confirmed decisions:
- One current organization; initialize/backfill one tenant.
- Organization users cannot belong to multiple tenants.
- Candidates are separate from organization users.
- Judge0 integration is future work unless this task explicitly says otherwise.

Open decisions / assumptions:
<List unresolved issues. Do not decide them silently.>

Scope and ownership:
May edit: <explicit paths>
Must not edit: <shared files or unrelated areas>
Interfaces/contracts to preserve: <API, schema, data, or behavior>

Validation:
<Focused test commands and expected cases>
Update backend/context/context.md in the same change if current facts,
architecture, behavior, APIs, schema, configuration, or decisions change.

Deliverable:
<Exact code changes or read-only report, risks, tests run, and stop condition>
```

## 4. Parallelization and shared-file rules

- Parallelize only tasks that can proceed independently without editing the same
  files or relying on incomplete results from another task.
- Assign one owner per model file, migration, API contract, shared interface, or
  context document. A shared-file owner coordinates any required changes.
- Do not let agents independently create competing schemas, migrations, route
  contracts, or abstractions for the same feature.
- Resolve ordering dependencies before dispatch. For example, a migration
  depending on a finalized entity model must wait for that model decision.
- Keep delegated objectives bounded and request execution/reporting, not a
  broad “improve the backend” assignment.
- Do not ask multiple agents to repeat the same review or implementation.

## 5. Integration and completion

The coordinator must:

1. Read each agent's output and inspect the resulting diff; agent claims are not
   validation.
2. Resolve integration conflicts and ensure code follows the module's public
   application interfaces and dependency direction.
3. Run focused tests and checks covering the requested behavior. Expand the
   test scope when shared schema, auth, or tenant enforcement is affected.
4. Verify migrations, route contracts, authorization boundaries, and
   user-owned changes were preserved.
5. Update [context.md](context.md) in the same change. Update
   [skills.md](skills.md) or this harness only if their practices/workflow
   changed.
6. Report files changed, validations run, known limitations, and any decisions
   still requiring the user.

Do not mark work complete when an agent result has not been integrated,
required tests have not been run, or required context updates are missing.
