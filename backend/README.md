# Assignment Portal Backend

The backend is a Python/FastAPI service for the Assignment Portal. It provides
employee authentication and administration, candidate onboarding and
invitations, question-bank management, online assessments, face and video
proctoring, manual answer review, and result exports.

The application currently serves one organization. It uses FastAPI routers,
SQLAlchemy ORM models, Pydantic schemas/settings, and module-level services.
The maintained architecture target is a modular monolith with Clean
Architecture boundaries, but the current codebase is a basic layered
Router-Service-ORM structure.

## Technology

- Python 3.12
- FastAPI and Uvicorn
- SQLAlchemy 2
- PostgreSQL, or Google Cloud SQL in production
- Alembic migrations
- JWT authentication
- Google Cloud Storage or local filesystem media storage
- SMTP email delivery
- InsightFace/DeepFace support for candidate face verification

## Application entry point

The ASGI application is defined in `main.py`:

```text
main:app
```

Available application-level endpoints include:

| Endpoint | Purpose |
| --- | --- |
| `GET /` | Running-status message |
| `GET /health` | Basic health check |
| `GET /docs` | Swagger UI |
| `GET /redoc` | ReDoc API documentation |
| `GET /uploads/{object_path}` | Download media from GCS or local uploads |

## API modules

| Module | Base prefix | Responsibilities |
| --- | --- | --- |
| `modules/auth` | `/auth` | Employee/candidate login, employee records and export, password recovery, department data, initial admin registration |
| `modules/onboarding` | `/onboarding` | Candidate registration and bulk invitation, test links, audit/log data, email recovery, candidate transfer and deletion |
| `modules/admin_questionaire` | `/admin` | Question-bank CRUD/export, programme/project/category administration, and question weightage |
| `modules/hat` | `/hat` | Candidate face checks, assessment configuration/questions/answers, completion, violations, test video, and result exports |
| `modules/verification` | `/verification` | Pending-candidate review, candidate answers, manual marking, batch marking, and pending counts |

The `admin_questionaire` package name is retained for compatibility; it is
spelled as shown by the current application imports.

## Project structure

```text
backend/
  main.py                 FastAPI application and router registration
  core/                   Database, configuration, security, and GCS helpers
  modules/
    auth/                 Authentication and organization employees
    onboarding/           Candidates, invitations, and candidate records
    admin_questionaire/   Questions and organization/project configuration
    hat/                  Assessment delivery and proctoring
    verification/         Human review and marking
  shared/                 Constants, enums, and shared response/email helpers
  alembic/                Migration environment and version history
  context/                Maintained backend architecture and engineering context
  requirement.txt         Python dependencies
  Dockerfile              Backend container definition
  test_db.py              Manual database inspection script
```

## Local setup

Run the backend from the repository root or from this directory.

### 1. Create a virtual environment

```bash
cd backend
python3.12 -m venv venv
source venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirement.txt
```

### 2. Configure environment variables

Create `backend/.env`. Copy the format below and replace every placeholder
with an environment-specific value. The settings loader requires `SECRET_KEY`;
database settings must be valid for the environment in which the server runs.

```dotenv
# Application
PORT=8000
ENVIRONMENT=local

# PostgreSQL database
DATABASE_URL=postgresql+psycopg2://<db_user>:<db_password>@<db_host>:5432/<db_name>

# Application security
SECRET_KEY=<replace-with-a-long-random-secret>
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=60

# Google authentication handoff
HOUSE_ENGINE_SECRET_KEY=
HOUSE_ENGINE_ALGORITHM=HS256
SSO_HANDOFF_EXPIRE_SECONDS=60

# Email behavior
EMAIL_SENDING_ENABLED=true

# Production SMTP
SMTP_HOST=
SMTP_PORT=587
SMTP_USERNAME=
SMTP_PASSWORD=
SMTP_FROM_EMAIL=
SMTP_USE_TLS=true

# Testing/staging SMTP overrides (optional)
TESTING_SMTP_HOST=
TESTING_SMTP_PORT=
TESTING_SMTP_USERNAME=
TESTING_SMTP_PASSWORD=
TESTING_SMTP_FROM_EMAIL=
TESTING_SMTP_USE_TLS=

# Base URLs
ASSESSMENT_TEST_URL=http://localhost:5174/
LOCAL_BASE_URL=http://localhost:5174/
TESTING_BASE_URL=
PRODUCTION_BASE_URL=

# Google Cloud SQL (production only)
DB_USER=
DB_PASS=
DB_NAME=
INSTANCE_CONNECTION_NAME=

# Google Cloud Storage
GCS_BUCKET_NAME=
GCS_PHOTOS_PREFIX=photos
GCS_RESUMES_PREFIX=resumes
GCS_VIDEOS_PREFIX=test_videos
```

For a local testing database, set `ENVIRONMENT=testing` and
`DATABASE_URL=postgresql+psycopg2://<db_user>:<db_password>@127.0.0.1:5432/<db_name>`.
For production Cloud SQL, set `ENVIRONMENT=production` and provide
`INSTANCE_CONNECTION_NAME`, `DB_USER`, `DB_PASS`, and `DB_NAME`; `DATABASE_URL`
is not used by the production database connector.

Do not commit real secrets or credentials. If credentials were previously
saved in a shared or version-controlled `.env`, replace them before deployment.

### 3. Apply database migrations

```bash
cd backend
alembic upgrade head
```

On startup, the application seeds departments, roles, programmes, and projects
that correspond to configured enum values when they do not already exist.

### 4. Start the API

```bash
uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

- API: `http://127.0.0.1:8000`
- Swagger: `http://127.0.0.1:8000/docs`
- ReDoc: `http://127.0.0.1:8000/redoc`
- Health: `http://127.0.0.1:8000/health`

## Docker

The backend container exposes port `8000` and starts Uvicorn as the application
process.

From the repository root:

```bash
docker compose up --build backend
```

The compose service sets `PORT=8000`. Provide runtime settings through a
`backend/.env` file or container environment variables.

## Database configuration

For local and testing environments, SQLAlchemy uses `DATABASE_URL`.

For `ENVIRONMENT=production`, the backend uses the Google Cloud SQL Python
Connector instead. Configure:

- `INSTANCE_CONNECTION_NAME`
- `DB_USER`
- `DB_PASS`
- `DB_NAME`

Use reviewed Alembic migrations for schema changes. Do not edit existing
migration history or add ad hoc production startup SQL.

The current SQLAlchemy table baseline can be generated for comparison with an
existing database:

```bash
cd backend
.venv/bin/python scripts/generate_schema_baseline.py
```

This writes `schema_baseline.sql`. It is reference DDL only and is not an
automatic migration or startup script. It intentionally excludes pgvector,
persistent candidate biometrics, tenant/RBAC/OTP, candidate onboarding, and
coding-assessment tables.

To compare the configured database read-only with the SQLAlchemy metadata:

```bash
cd backend
.venv/bin/python scripts/compare_schema_baseline.py
```

The comparison does not create or alter tables. It reports missing/extra
tables, columns, keys, foreign keys, and indexes.

## Authentication

The backend uses signed JWT access tokens and password hashing. The frontend
proxy is accommodated by a custom bearer/OAuth dependency that can inspect
`x-app-authorization` before `Authorization`.

The current authentication model is employee-focused JWT/RBAC implementation,
not the separate tenant-aware identity and permission model described by the
design ERD.

## Email

Email behavior is controlled by `ENVIRONMENT` and `EMAIL_SENDING_ENABLED`:

- `local`: email is always suppressed, regardless of the enabled setting
- `testing`/`staging`: uses testing SMTP overrides when provided
- `production`/`prod`: uses production SMTP settings

Important SMTP settings include `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`,
`SMTP_PASSWORD`, `SMTP_FROM_EMAIL`, and `SMTP_USE_TLS`. Testing overrides use
the `TESTING_SMTP_*` names.

Base URLs for generated links are selected from `LOCAL_BASE_URL`,
`TESTING_BASE_URL`, or `PRODUCTION_BASE_URL`, falling back to
`ASSESSMENT_TEST_URL`.

## Media storage

Candidate photos, resumes, and test videos are stored as media references.
In production, GCS is used when `GCS_BUCKET_NAME` is configured. Other
environments use the local media directory. The configured prefixes are
`GCS_PHOTOS_PREFIX`, `GCS_RESUMES_PREFIX`, and `GCS_VIDEOS_PREFIX`.

The `/uploads/{object_path}` route tries GCS first and then resolves a
bounded local path beneath the configured media directory.

## Face and proctoring behavior

The HAT module supports candidate face verification and violation/media
handling. The default implementation uses InsightFace `FaceAnalysis` with the
`buffalo_s` model and cosine comparison. An alternate DeepFace/ArcFace path also
exists.

Embeddings are currently computed for in-memory comparison and are not
persisted in a biometric table. Registered candidate photos and webcam capture
files are used for verification; temporary capture files should be cleaned up
after processing.

Persistent biometric storage would require additional consent, retention,
model-version, access-control, and deletion decisions and is not implemented
by this backend merely because it appears in the design ERD.

## Testing and validation

There is currently no general automated test suite under `backend/tests`.
`test_db.py` is a manual database-inspection script, not an automated test
runner.

Before moving or refactoring existing service behavior, add characterization
tests. Future database/API/migration coverage should verify:

- Authentication and authorization
- Candidate and assessment data preservation
- Cross-tenant isolation if tenant support is introduced
- Forward-only migration behavior
- Storage and media fallback behavior
- Email suppression and environment-specific delivery
- External execution adapters with fake providers rather than live services

Useful smoke checks:

```bash
curl http://127.0.0.1:8000/
curl http://127.0.0.1:8000/health
curl http://127.0.0.1:8000/openapi.json
```

## Maintained backend context

Before backend changes, read:

- `context/AGENTS.md`
- `context/context.md`
- `context/skills.md`
- `context/harness.md`

These documents describe verified implementation status, engineering practices,
and known limitations. The ERD and future module names in `context/context.md`
are design inputs, not evidence that tenancy, the new RBAC/OTP model,
persistent biometrics, or coding/Judge0 assessment has been implemented.
