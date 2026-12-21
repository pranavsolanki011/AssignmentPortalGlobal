-- =====================================================================
--  Assessment & Onboarding Platform  -  PostgreSQL schema
--  Multi-tenant | RBAC | OTP | Proctored assessments | Onboarding
--  Run once on an empty database:  psql -d your_db -f schema.sql
--  Requires PostgreSQL 13+ and the pgvector extension (face embeddings)
-- =====================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS vector;   -- for candidate_biometrics.face_embedding

-- =====================================================================
-- ENUM TYPES (one per column, created before the tables)
-- =====================================================================

CREATE TYPE tenant_status_enum AS ENUM ('TRIAL', 'ACTIVE', 'SUSPENDED');
CREATE TYPE subscription_status_enum AS ENUM ('ACTIVE', 'PAST_DUE', 'CANCELLED');
CREATE TYPE platform_role_type_enum AS ENUM ('NONE', 'SUPER_ADMIN', 'PLATFORM_SUPPORT');
CREATE TYPE membership_status_enum AS ENUM ('INVITED', 'ACTIVE', 'SUSPENDED');
CREATE TYPE role_code_enum AS ENUM ('ORG_ADMIN', 'TA_ADMIN', 'QA_ADMIN', 'MANAGER', 'LEAD', 'TA', 'EVALUATOR');
CREATE TYPE scope_type_enum AS ENUM ('TENANT', 'DEPARTMENT', 'PROGRAMME', 'PROJECT');
CREATE TYPE question_type_enum AS ENUM ('OBJECTIVE', 'SUBJECTIVE', 'CODING');
CREATE TYPE lifecycle_stage_enum AS ENUM ('INVITED', 'REGISTERED', 'TESTED', 'SELECTED', 'ONBOARDING', 'HIRED');
CREATE TYPE otp_purpose_enum AS ENUM ('LOGIN', 'CANDIDATE_REGISTRATION', 'INVITE_VERIFICATION', 'PASSWORD_RESET');
CREATE TYPE otp_status_enum AS ENUM ('PENDING', 'VERIFIED', 'EXPIRED', 'LOCKED');
CREATE TYPE assignment_status_enum AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'EXPIRED');
CREATE TYPE proctoring_review_status_enum AS ENUM ('CLEAN', 'FLAGGED', 'CLEARED', 'DISQUALIFIED');
CREATE TYPE violation_type_enum AS ENUM ('TAB_SWITCH', 'FACE_MISMATCH', 'EXTENSION', 'COPY_PASTE', 'AUDIO_VIDEO');
CREATE TYPE violation_severity_enum AS ENUM ('LOW', 'MEDIUM', 'HIGH');
CREATE TYPE onboarding_status_enum AS ENUM ('OFFER_SENT', 'DOCS_PENDING', 'VERIFIED', 'EMP_CODE_ISSUED');
CREATE TYPE invitation_event_type_enum AS ENUM ('INVITE_SENT', 'RESENT', 'TRANSFERRED', 'DELETED');

-- =====================================================================
-- DOMAIN 1: PLATFORM CONTROL PLANE
-- =====================================================================

CREATE TABLE subscription_plans (
    id                          SERIAL       PRIMARY KEY,
    code                        VARCHAR(30)  NOT NULL UNIQUE,      -- FREE, GOLD, PLATINUM, ENTERPRISE
    name                        VARCHAR(100) NOT NULL,
    max_org_admins              INT          NOT NULL DEFAULT 0,
    max_quizzer_users           INT          NOT NULL DEFAULT 0,
    max_candidate_onboardings   INT                                -- NULL = unlimited
);

CREATE TABLE tenants (
    id      UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    slug    VARCHAR(100) NOT NULL UNIQUE,
    name    VARCHAR(200) NOT NULL,
    status  tenant_status_enum  NOT NULL DEFAULT 'TRIAL'
);

CREATE TABLE tenant_subscriptions (
    id          SERIAL      PRIMARY KEY,
    tenant_id   UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    plan_id     INT         NOT NULL REFERENCES subscription_plans(id),
    status      subscription_status_enum NOT NULL DEFAULT 'ACTIVE',
    expires_at  TIMESTAMPTZ
);

-- =====================================================================
-- DOMAIN 2: IDENTITY, RBAC & OTP  (part 1)
-- =====================================================================

CREATE TABLE users (
    id             UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    email          VARCHAR(255) NOT NULL UNIQUE,
    password_hash  VARCHAR(255) NOT NULL,
    full_name      VARCHAR(200) NOT NULL,
    platform_role  platform_role_type_enum  NOT NULL DEFAULT 'NONE',
    otp_enabled    BOOLEAN      NOT NULL DEFAULT FALSE
);

CREATE TABLE platform_audit_log (
    id                BIGSERIAL    PRIMARY KEY,
    actor_user_id     UUID         REFERENCES users(id) ON DELETE SET NULL,
    target_tenant_id  UUID         REFERENCES tenants(id) ON DELETE SET NULL,  -- NULL for global actions
    action            VARCHAR(100) NOT NULL,   -- TENANT_CREATED, PLAN_UPGRADED, ...
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- =====================================================================
-- DOMAIN 3: ORG STRUCTURE
-- =====================================================================

CREATE TABLE departments (
    id         SERIAL       PRIMARY KEY,
    tenant_id  UUID         NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name       VARCHAR(150) NOT NULL,
    UNIQUE (tenant_id, name)
);

CREATE TABLE programmes (
    id             SERIAL       PRIMARY KEY,
    tenant_id      UUID         NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    department_id  INT          NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
    name           VARCHAR(150) NOT NULL,
    UNIQUE (tenant_id, name)
);

CREATE TABLE projects (
    id                     SERIAL       PRIMARY KEY,
    tenant_id              UUID         NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    programme_id           INT          NOT NULL REFERENCES programmes(id) ON DELETE CASCADE,
    name                   VARCHAR(150) NOT NULL,
    pass_mark              INT          NOT NULL DEFAULT 0,
    test_duration_minutes  INT          NOT NULL DEFAULT 60,
    total_questions        INT          NOT NULL DEFAULT 0,
    UNIQUE (tenant_id, programme_id, name)
);

CREATE TABLE employee (
    id             SERIAL       PRIMARY KEY,
    tenant_id      UUID         NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    employee_code  VARCHAR(50)  NOT NULL,
    full_name      VARCHAR(200) NOT NULL,
    email          VARCHAR(255) NOT NULL,
    department_id  INT          REFERENCES departments(id) ON DELETE SET NULL,
    parent_id      INT          REFERENCES employee(id) ON DELETE SET NULL,   -- manager / lead
    UNIQUE (tenant_id, email),
    UNIQUE (tenant_id, employee_code)
);

-- =====================================================================
-- DOMAIN 2: IDENTITY, RBAC & OTP  (part 2 - needs employee)
-- =====================================================================

CREATE TABLE tenant_memberships (
    id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id    UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id      UUID        NOT NULL REFERENCES users(id)   ON DELETE CASCADE,
    employee_id  INT         REFERENCES employee(id) ON DELETE SET NULL,  -- NULL for external Org Admins
    is_org_admin BOOLEAN     NOT NULL DEFAULT FALSE,
    status       membership_status_enum NOT NULL DEFAULT 'INVITED',
    UNIQUE (tenant_id, user_id)
);

CREATE TABLE roles (
    id         SERIAL       PRIMARY KEY,
    tenant_id  UUID         REFERENCES tenants(id) ON DELETE CASCADE,   -- NULL = system template role
    code       role_code_enum NOT NULL,
    name       VARCHAR(100) NOT NULL
);
CREATE UNIQUE INDEX uq_roles_tenant_code
    ON roles (COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

CREATE TABLE permissions (
    id      SERIAL       PRIMARY KEY,
    code    VARCHAR(100) NOT NULL UNIQUE,   -- e.g. candidate:bulk_invite, question:approve
    module  VARCHAR(50)  NOT NULL           -- RBAC, CANDIDATES, QUESTIONS, PROCTORING, GRADING, ONBOARDING
);

CREATE TABLE role_permissions (
    role_id        INT NOT NULL REFERENCES roles(id)       ON DELETE CASCADE,
    permission_id  INT NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE user_role_assignments (
    id             SERIAL      PRIMARY KEY,
    membership_id  UUID        NOT NULL REFERENCES tenant_memberships(id) ON DELETE CASCADE,
    role_id        INT         NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    scope_type     scope_type_enum NOT NULL DEFAULT 'TENANT',
    department_id  INT         REFERENCES departments(id) ON DELETE CASCADE,
    programme_id   INT         REFERENCES programmes(id)  ON DELETE CASCADE,
    project_id     INT         REFERENCES projects(id)    ON DELETE CASCADE
);

-- =====================================================================
-- DOMAIN 3: QUESTION BANK
-- =====================================================================

CREATE TABLE question_categories (
    id            SERIAL       PRIMARY KEY,
    tenant_id     UUID         REFERENCES tenants(id) ON DELETE CASCADE,  -- NULL = global category
    display_name  VARCHAR(150) NOT NULL
);
CREATE UNIQUE INDEX uq_question_categories_tenant_name
    ON question_categories (COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid), display_name);

CREATE TABLE project_categories (
    id           SERIAL           PRIMARY KEY,
    project_id   INT              NOT NULL REFERENCES projects(id)            ON DELETE CASCADE,
    category_id  INT              NOT NULL REFERENCES question_categories(id) ON DELETE CASCADE,
    weightage    DOUBLE PRECISION NOT NULL DEFAULT 0,
    UNIQUE (project_id, category_id)
);

CREATE TABLE question_bank (
    id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID         REFERENCES tenants(id) ON DELETE CASCADE,  -- NULL = global question DB
    category_id     INT          NOT NULL REFERENCES question_categories(id),
    question_type   question_type_enum  NOT NULL,
    difficulty      VARCHAR(20),
    question_text   TEXT         NOT NULL,
    options         JSONB,                       -- objective choices
    correct_answer  TEXT,                        -- objective key / model answer for subjective
    marks           INT          NOT NULL DEFAULT 1,
    metadata        JSONB                        -- ai_rubric, compiler_lang, test_cases
);

-- =====================================================================
-- DOMAIN 4: CANDIDATE PIPELINE, PROCTORING & ONBOARDING
-- =====================================================================

CREATE TABLE candidate (
    id               SERIAL       PRIMARY KEY,
    tenant_id        UUID         NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    first_name       VARCHAR(100) NOT NULL,
    last_name        VARCHAR(100),
    email            VARCHAR(255) NOT NULL,
    phone            VARCHAR(30),
    lifecycle_stage  lifecycle_stage_enum  NOT NULL DEFAULT 'INVITED',
    UNIQUE (tenant_id, email)
);

-- OTP (needs users + candidate)
CREATE TABLE otp_challenges (
    id            UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       UUID         REFERENCES users(id)     ON DELETE CASCADE,   -- staff / admin OTP
    candidate_id  INT          REFERENCES candidate(id) ON DELETE CASCADE,   -- candidate OTP
    purpose       otp_purpose_enum  NOT NULL,
    otp_hash      VARCHAR(255) NOT NULL,         -- hashed code, never plain text
    expires_at    TIMESTAMPTZ  NOT NULL,
    status        otp_status_enum  NOT NULL DEFAULT 'PENDING',
    CHECK (user_id IS NOT NULL OR candidate_id IS NOT NULL)
);

CREATE TABLE candidate_biometrics (
    id             SERIAL       PRIMARY KEY,
    candidate_id   INT          NOT NULL UNIQUE REFERENCES candidate(id) ON DELETE CASCADE,
    face_embedding VECTOR(512),
    is_verified    BOOLEAN      NOT NULL DEFAULT FALSE
);

CREATE TABLE candidate_test_assignment (
    id                      SERIAL       PRIMARY KEY,
    candidate_id            INT          NOT NULL REFERENCES candidate(id) ON DELETE CASCADE,
    project_id              INT          REFERENCES projects(id) ON DELETE SET NULL,
    invited_by_employee_id  INT          REFERENCES employee(id) ON DELETE SET NULL,
    invite_token            VARCHAR(100) NOT NULL UNIQUE,
    status                  assignment_status_enum  NOT NULL DEFAULT 'PENDING'
);

CREATE TABLE test_assigned_to_candidate (
    id                        SERIAL           PRIMARY KEY,
    assignment_id             INT              NOT NULL REFERENCES candidate_test_assignment(id) ON DELETE CASCADE,
    attempt_number            INT              NOT NULL DEFAULT 1,
    total_score               DOUBLE PRECISION,
    passed                    BOOLEAN,
    proctoring_review_status  proctoring_review_status_enum      NOT NULL DEFAULT 'CLEAN',
    UNIQUE (assignment_id, attempt_number)
);

CREATE TABLE question_assigned_to_candidate (
    id                      SERIAL           PRIMARY KEY,
    test_attempt_id         INT              NOT NULL REFERENCES test_assigned_to_candidate(id) ON DELETE CASCADE,
    question_id             UUID             NOT NULL REFERENCES question_bank(id),
    candidate_response      TEXT,                          -- objective choice OR subjective answer text
    final_marks_awarded     DOUBLE PRECISION,
    -- grading of subjective answers
    ai_suggested_score      DOUBLE PRECISION,
    ai_evaluation_feedback  TEXT,
    graded_by_employee_id   INT              REFERENCES employee(id) ON DELETE SET NULL,
    graded_at               TIMESTAMPTZ,
    UNIQUE (test_attempt_id, question_id)
);

CREATE TABLE test_violation (
    id               SERIAL      PRIMARY KEY,
    test_attempt_id  INT         NOT NULL REFERENCES test_assigned_to_candidate(id) ON DELETE CASCADE,
    violation_type   violation_type_enum NOT NULL,
    severity         violation_severity_enum NOT NULL DEFAULT 'LOW'
);

CREATE TABLE candidate_onboarding (
    id                      SERIAL      PRIMARY KEY,
    candidate_id            INT         NOT NULL UNIQUE REFERENCES candidate(id) ON DELETE CASCADE,
    managed_by_employee_id  INT         REFERENCES employee(id) ON DELETE SET NULL,
    onboarding_status       onboarding_status_enum NOT NULL DEFAULT 'OFFER_SENT'
);

CREATE TABLE invitation_audit_log (
    id             BIGSERIAL    PRIMARY KEY,
    candidate_id   INT          NOT NULL REFERENCES candidate(id) ON DELETE CASCADE,
    assignment_id  INT          REFERENCES candidate_test_assignment(id) ON DELETE SET NULL,
    event_type     invitation_event_type_enum  NOT NULL,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- =====================================================================
-- INDEXES on foreign keys (speed up joins and tenant filtering)
-- =====================================================================

CREATE INDEX idx_tenant_subscriptions_tenant   ON tenant_subscriptions (tenant_id);
CREATE INDEX idx_platform_audit_log_tenant     ON platform_audit_log (target_tenant_id, created_at);
CREATE INDEX idx_programmes_department         ON programmes (department_id);
CREATE INDEX idx_projects_programme            ON projects (programme_id);
CREATE INDEX idx_employee_department           ON employee (department_id);
CREATE INDEX idx_employee_parent               ON employee (parent_id);
CREATE INDEX idx_memberships_user              ON tenant_memberships (user_id);
CREATE INDEX idx_user_role_assignments_member  ON user_role_assignments (membership_id);
CREATE INDEX idx_question_bank_tenant_category ON question_bank (tenant_id, category_id);
CREATE INDEX idx_question_bank_type            ON question_bank (question_type);
CREATE INDEX idx_otp_user                      ON otp_challenges (user_id, status);
CREATE INDEX idx_otp_candidate                 ON otp_challenges (candidate_id, status);
CREATE INDEX idx_assignment_candidate          ON candidate_test_assignment (candidate_id);
CREATE INDEX idx_attempt_assignment            ON test_assigned_to_candidate (assignment_id);
CREATE INDEX idx_qatc_attempt                  ON question_assigned_to_candidate (test_attempt_id);
CREATE INDEX idx_qatc_ungraded                 ON question_assigned_to_candidate (graded_at) WHERE graded_at IS NULL;
CREATE INDEX idx_violation_attempt             ON test_violation (test_attempt_id);
CREATE INDEX idx_invitation_log_candidate      ON invitation_audit_log (candidate_id);

COMMIT;
