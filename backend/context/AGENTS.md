# Backend Agent Instructions

These instructions are the entrypoint for backend work. Keep all backend
guidance documents together in this directory.

## Required context

Before investigating or changing backend code, read:

1. [context.md](context.md) for verified application state,
   requirements, architecture decisions, and known gaps.
2. [skills.md](skills.md) for implementation and validation
   practices.
3. [harness.md](harness.md) for task planning, delegation, and
   integration expectations.

Do not treat sections marked proposed, future, or unconfirmed as implemented or
approved. If user instructions conflict with the documents, follow the latest
explicit user decision and update the documents in the same change.

## Architecture

- Current code is a basic layered Router–Service–ORM Model architecture.
- New and refactored code should follow a **modular monolith with Clean
  Architecture and Ports and Adapters at boundaries**. Keep business domains
  cohesive and within the existing deployable application.
- Keep FastAPI routes thin. Put orchestration in focused application use cases;
  put business rules in the domain; isolate SQLAlchemy and external systems
  behind infrastructure/repository adapters.
- Preserve existing API contracts and data behavior unless a change is
  explicitly requested and tested.
- Do not introduce microservices, new infrastructure, dependencies, or
  abstractions without a concrete requirement.

## Multi-agent work

For substantial work with genuinely independent parts, follow
[harness.md](harness.md). Every delegated task must receive the
relevant project context, user decisions, constraints, owned files, and
validation requirements in its prompt; do not rely on an agent seeing this
conversation or inferring context from a short instruction.

Use one clear owner per file or shared schema. The coordinating agent is
responsible for integrating results, running the required validation, and
updating `context.md`.

## Context maintenance

Update [context.md](context.md) in the same change whenever
backend APIs, behavior, models, migrations, module ownership, configuration,
integrations, operational procedures, tests, or agreed requirements change.
Update [skills.md](skills.md) or
[harness.md](harness.md) if the engineering practices or agent
workflow change. Check the context document's update checklist before
finishing.
