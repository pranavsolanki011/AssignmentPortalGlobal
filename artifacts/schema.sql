-- =====================================================================
--  Assessment & Onboarding Platform  -  PostgreSQL schema
--  Multi-tenant | RBAC | OTP | Proctored assessments | Onboarding
--  Coding assessment (Judge0) | File storage (GCS)
--  Run once on an empty database:  psql -d your_db -f schema.sql
--  Requires PostgreSQL 13+ (no extensions needed)
--  Every primary key is a UUID (gen_random_uuid()); foreign keys are UUID too
--  Files (photos, resumes, recordings) live in a private GCS bucket;
--  the database stores only object keys in candidate_files.
-- =====================================================================

BEGIN;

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
CREATE TYPE candidate_file_type_enum AS ENUM ('PHOTO', 'RESUME', 'ID_PROOF', 'FACE_REFERENCE', 'ONBOARDING_DOCUMENT', 'WEBCAM_RECORDING', 'VIOLATION_SNAPSHOT', 'OTHER');
CREATE TYPE file_upload_status_enum AS ENUM ('PENDING', 'UPLOADED', 'DELETED');
CREATE TYPE coding_visibility_enum AS ENUM ('PRIVATE', 'PUBLIC');
CREATE TYPE judge_result_status_enum AS ENUM ('QUEUED', 'PROCESSING', 'ACCEPTED', 'WRONG_ANSWER', 'TIME_LIMIT_EXCEEDED', 'COMPILATION_ERROR', 'RUNTIME_ERROR', 'INTERNAL_ERROR');
CREATE TYPE judge_job_status_enum AS ENUM ('QUEUED', 'RUNNING', 'COMPLETED', 'FAILED');

-- =====================================================================
-- DOMAIN 1: PLATFORM CONTROL PLANE
-- =====================================================================

CREATE TABLE subscription_plans (
    id                          UUID       PRIMARY KEY DEFAULT gen_random_uuid(),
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
    id          UUID      PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id   UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    plan_id     UUID         NOT NULL REFERENCES subscription_plans(id),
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
    id                UUID    PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id     UUID         REFERENCES users(id) ON DELETE SET NULL,
    target_tenant_id  UUID         REFERENCES tenants(id) ON DELETE SET NULL,  -- NULL for global actions
    action            VARCHAR(100) NOT NULL,   -- TENANT_CREATED, PLAN_UPGRADED, ...
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- =====================================================================
-- DOMAIN 3: ORG STRUCTURE
-- =====================================================================

CREATE TABLE departments (
    id         UUID       PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id  UUID         NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name       VARCHAR(150) NOT NULL,
    UNIQUE (tenant_id, name)
);

CREATE TABLE programmes (
    id             UUID       PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id      UUID         NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    department_id  UUID          NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
    name           VARCHAR(150) NOT NULL,
    UNIQUE (tenant_id, name)
);

CREATE TABLE projects (
    id                     UUID       PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id              UUID         NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    programme_id           UUID          NOT NULL REFERENCES programmes(id) ON DELETE CASCADE,
    name                   VARCHAR(150) NOT NULL,
    pass_mark              INT          NOT NULL DEFAULT 0,
    test_duration_minutes  INT          NOT NULL DEFAULT 60,
    total_questions        INT          NOT NULL DEFAULT 0,
    UNIQUE (tenant_id, programme_id, name)
);

CREATE TABLE employee (
    id             UUID       PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id      UUID         NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    employee_code  VARCHAR(50)  NOT NULL,
    full_name      VARCHAR(200) NOT NULL,
    email          VARCHAR(255) NOT NULL,
    department_id  UUID          REFERENCES departments(id) ON DELETE SET NULL,
    parent_id      UUID          REFERENCES employee(id) ON DELETE SET NULL,   -- manager / lead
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
    employee_id  UUID         REFERENCES employee(id) ON DELETE SET NULL,  -- NULL for external Org Admins
    is_org_admin BOOLEAN     NOT NULL DEFAULT FALSE,
    status       membership_status_enum NOT NULL DEFAULT 'INVITED',
    UNIQUE (tenant_id, user_id)
);

CREATE TABLE roles (
    id         UUID       PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id  UUID         REFERENCES tenants(id) ON DELETE CASCADE,   -- NULL = system template role
    code       role_code_enum NOT NULL,
    name       VARCHAR(100) NOT NULL
);
CREATE UNIQUE INDEX uq_roles_tenant_code
    ON roles (COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

CREATE TABLE permissions (
    id      UUID       PRIMARY KEY DEFAULT gen_random_uuid(),
    code    VARCHAR(100) NOT NULL UNIQUE,   -- e.g. candidate:bulk_invite, question:approve
    module  VARCHAR(50)  NOT NULL           -- RBAC, CANDIDATES, QUESTIONS, PROCTORING, GRADING, ONBOARDING
);

CREATE TABLE role_permissions (
    role_id        UUID NOT NULL REFERENCES roles(id)       ON DELETE CASCADE,
    permission_id  UUID NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE user_role_assignments (
    id             UUID      PRIMARY KEY DEFAULT gen_random_uuid(),
    membership_id  UUID        NOT NULL REFERENCES tenant_memberships(id) ON DELETE CASCADE,
    role_id        UUID         NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    scope_type     scope_type_enum NOT NULL DEFAULT 'TENANT',
    department_id  UUID         REFERENCES departments(id) ON DELETE CASCADE,
    programme_id   UUID         REFERENCES programmes(id)  ON DELETE CASCADE,
    project_id     UUID         REFERENCES projects(id)    ON DELETE CASCADE
);

-- =====================================================================
-- DOMAIN 3: QUESTION BANK
-- =====================================================================

CREATE TABLE question_categories (
    id            UUID       PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     UUID         REFERENCES tenants(id) ON DELETE CASCADE,  -- NULL = global category
    display_name  VARCHAR(150) NOT NULL
);
CREATE UNIQUE INDEX uq_question_categories_tenant_name
    ON question_categories (COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid), display_name);

CREATE TABLE project_categories (
    id           UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id   UUID              NOT NULL REFERENCES projects(id)            ON DELETE CASCADE,
    category_id  UUID              NOT NULL REFERENCES question_categories(id) ON DELETE CASCADE,
    weightage    DOUBLE PRECISION NOT NULL DEFAULT 0,
    UNIQUE (project_id, category_id)
);

CREATE TABLE question_bank (
    id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID         REFERENCES tenants(id) ON DELETE CASCADE,  -- NULL = global question DB
    category_id     UUID          NOT NULL REFERENCES question_categories(id),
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
    id               UUID       PRIMARY KEY DEFAULT gen_random_uuid(),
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
    candidate_id  UUID          REFERENCES candidate(id) ON DELETE CASCADE,   -- candidate OTP
    purpose       otp_purpose_enum  NOT NULL,
    otp_hash      VARCHAR(255) NOT NULL,         -- hashed code, never plain text
    expires_at    TIMESTAMPTZ  NOT NULL,
    status        otp_status_enum  NOT NULL DEFAULT 'PENDING',
    CHECK (user_id IS NOT NULL OR candidate_id IS NOT NULL)
);

CREATE TABLE candidate_test_assignment (
    id                      UUID       PRIMARY KEY DEFAULT gen_random_uuid(),
    candidate_id            UUID          NOT NULL REFERENCES candidate(id) ON DELETE CASCADE,
    project_id              UUID          REFERENCES projects(id) ON DELETE SET NULL,
    invited_by_employee_id  UUID          REFERENCES employee(id) ON DELETE SET NULL,
    invite_token            VARCHAR(100) NOT NULL UNIQUE,
    status                  assignment_status_enum  NOT NULL DEFAULT 'PENDING'
);

CREATE TABLE test_assigned_to_candidate (
    id                        UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
    assignment_id             UUID              NOT NULL REFERENCES candidate_test_assignment(id) ON DELETE CASCADE,
    attempt_number            INT              NOT NULL DEFAULT 1,
    total_score               DOUBLE PRECISION,
    passed                    BOOLEAN,
    proctoring_review_status  proctoring_review_status_enum      NOT NULL DEFAULT 'CLEAN',
    UNIQUE (assignment_id, attempt_number)
);

-- ---------------------------------------------------------------------
-- FILE STORAGE: one row per file stored in the GCS bucket
-- (photo, resume, ID proof, onboarding docs, webcam recording, snapshots)
-- ---------------------------------------------------------------------
CREATE TABLE candidate_files (
    id                       UUID                     PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id                UUID                     NOT NULL REFERENCES tenants(id)   ON DELETE CASCADE,
    candidate_id             UUID                      NOT NULL REFERENCES candidate(id) ON DELETE CASCADE,
    test_attempt_id          UUID                      REFERENCES test_assigned_to_candidate(id) ON DELETE CASCADE,
    file_type                candidate_file_type_enum NOT NULL,
    object_key               VARCHAR(500)             NOT NULL UNIQUE,   -- path in the bucket, never a public URL
    original_filename        VARCHAR(255),
    content_type             VARCHAR(100),
    size_bytes               BIGINT,
    upload_status            file_upload_status_enum  NOT NULL DEFAULT 'PENDING',
    is_current               BOOLEAN                  NOT NULL DEFAULT TRUE,   -- active photo / resume
    uploaded_by_employee_id  UUID                      REFERENCES employee(id) ON DELETE SET NULL,  -- NULL when the candidate uploads
    created_at               TIMESTAMPTZ              NOT NULL DEFAULT now(),
    -- test_attempt_id is used only for proctoring files
    CHECK ((file_type IN ('WEBCAM_RECORDING', 'VIOLATION_SNAPSHOT')) = (test_attempt_id IS NOT NULL))
);
-- only one current photo / resume / face reference per candidate (OTHER types can have many)
CREATE UNIQUE INDEX uq_candidate_files_current
    ON candidate_files (candidate_id, file_type)
    WHERE is_current AND file_type IN ('PHOTO', 'RESUME', 'FACE_REFERENCE');

CREATE TABLE question_assigned_to_candidate (
    id                      UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
    test_attempt_id         UUID              NOT NULL REFERENCES test_assigned_to_candidate(id) ON DELETE CASCADE,
    question_id             UUID             NOT NULL REFERENCES question_bank(id),
    candidate_response      TEXT,                          -- objective choice OR subjective answer text
    final_marks_awarded     DOUBLE PRECISION,
    -- grading of subjective answers
    ai_suggested_score      DOUBLE PRECISION,
    ai_evaluation_feedback  TEXT,
    graded_by_employee_id   UUID              REFERENCES employee(id) ON DELETE SET NULL,
    graded_at               TIMESTAMPTZ,
    UNIQUE (test_attempt_id, question_id)
);

CREATE TABLE test_violation (
    id               UUID      PRIMARY KEY DEFAULT gen_random_uuid(),
    test_attempt_id  UUID         NOT NULL REFERENCES test_assigned_to_candidate(id) ON DELETE CASCADE,
    violation_type   violation_type_enum NOT NULL,
    severity         violation_severity_enum NOT NULL DEFAULT 'LOW',
    snapshot_file_id UUID        REFERENCES candidate_files(id) ON DELETE SET NULL   -- evidence image
);

CREATE TABLE candidate_onboarding (
    id                      UUID      PRIMARY KEY DEFAULT gen_random_uuid(),
    candidate_id            UUID         NOT NULL UNIQUE REFERENCES candidate(id) ON DELETE CASCADE,
    managed_by_employee_id  UUID         REFERENCES employee(id) ON DELETE SET NULL,
    onboarding_status       onboarding_status_enum NOT NULL DEFAULT 'OFFER_SENT'
);

CREATE TABLE invitation_audit_log (
    id             UUID    PRIMARY KEY DEFAULT gen_random_uuid(),
    candidate_id   UUID          NOT NULL REFERENCES candidate(id) ON DELETE CASCADE,
    assignment_id  UUID          REFERENCES candidate_test_assignment(id) ON DELETE SET NULL,
    event_type     invitation_event_type_enum  NOT NULL,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- =====================================================================
-- DOMAIN 5: CODING ASSESSMENT (Judge0)
-- =====================================================================

-- One-to-one extension of question_bank for CODING questions
CREATE TABLE coding_problem (
    question_id          UUID                   PRIMARY KEY REFERENCES question_bank(id) ON DELETE CASCADE,
    slug                 VARCHAR(150)           NOT NULL,
    description_md       TEXT                   NOT NULL,
    constraints          TEXT,
    examples             JSONB,
    starter_code         JSONB,                 -- per language
    reference_solution   JSONB,                 -- per language, never sent to candidates
    visibility           coding_visibility_enum NOT NULL DEFAULT 'PRIVATE',
    time_limit_config    VARCHAR(50),
    memory_limit_config  VARCHAR(50)
);

-- question_id must point to a question whose type is CODING
CREATE FUNCTION trg_coding_problem_check_type() RETURNS trigger AS $$
BEGIN
    IF (SELECT question_type FROM question_bank WHERE id = NEW.question_id) <> 'CODING' THEN
        RAISE EXCEPTION 'question % is not a CODING question', NEW.question_id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER coding_problem_check_type
    BEFORE INSERT OR UPDATE OF question_id ON coding_problem
    FOR EACH ROW EXECUTE FUNCTION trg_coding_problem_check_type();

CREATE TABLE coding_test_case (
    id                 UUID    PRIMARY KEY DEFAULT gen_random_uuid(),
    coding_problem_id  UUID    NOT NULL REFERENCES coding_problem(question_id) ON DELETE CASCADE,
    sequence_no        INT     NOT NULL,
    stdin              TEXT,
    expected_output    TEXT    NOT NULL,
    is_hidden          BOOLEAN NOT NULL DEFAULT TRUE,     -- hidden cases are never sent to candidates
    weight             INT     NOT NULL DEFAULT 1,
    timeout_ms         INT     NOT NULL DEFAULT 2000,
    UNIQUE (coding_problem_id, sequence_no)
);

CREATE TABLE language (
    id                  UUID       PRIMARY KEY DEFAULT gen_random_uuid(),
    code                VARCHAR(30)  NOT NULL UNIQUE,     -- python3, java, cpp ...
    name                VARCHAR(100) NOT NULL,
    judge0_language_id  INT          NOT NULL UNIQUE,
    is_active           BOOLEAN      NOT NULL DEFAULT TRUE
);

CREATE TABLE coding_language_support (
    coding_problem_id  UUID    NOT NULL REFERENCES coding_problem(question_id) ON DELETE CASCADE,
    language_id        UUID     NOT NULL REFERENCES language(id) ON DELETE CASCADE,
    is_active          BOOLEAN NOT NULL DEFAULT TRUE,
    PRIMARY KEY (coding_problem_id, language_id)
);

-- Latest aggregate result of one submission; a test attempt can have many (retries / history)
CREATE TABLE coding_submission (
    id                    UUID                     PRIMARY KEY DEFAULT gen_random_uuid(),
    test_attempt_id       UUID                      NOT NULL REFERENCES test_assigned_to_candidate(id) ON DELETE CASCADE,
    question_assigned_id  UUID                      REFERENCES question_assigned_to_candidate(id) ON DELETE SET NULL,
    candidate_id          UUID                      NOT NULL REFERENCES candidate(id) ON DELETE CASCADE,
    coding_problem_id     UUID                     NOT NULL REFERENCES coding_problem(question_id),
    language_id           UUID                      NOT NULL REFERENCES language(id),
    source_code           TEXT                     NOT NULL,
    status                judge_result_status_enum NOT NULL DEFAULT 'QUEUED',
    score                 DOUBLE PRECISION,
    passed                BOOLEAN,
    total_passed          INT                      NOT NULL DEFAULT 0,
    total_test_cases      INT                      NOT NULL DEFAULT 0,
    stdout                TEXT,
    stderr                TEXT,
    compile_output        TEXT,
    memory                VARCHAR(30),
    execution_time        VARCHAR(30),
    submitted_at          TIMESTAMPTZ              NOT NULL DEFAULT now()
);

-- Immutable per-test-case evidence
CREATE TABLE test_case_execution (
    id               UUID                     PRIMARY KEY DEFAULT gen_random_uuid(),
    submission_id    UUID                     NOT NULL REFERENCES coding_submission(id) ON DELETE CASCADE,
    test_case_id     UUID                     NOT NULL REFERENCES coding_test_case(id),
    judge0_token     VARCHAR(100),
    status           judge_result_status_enum NOT NULL DEFAULT 'QUEUED',
    passed           BOOLEAN,
    actual_output    TEXT,
    expected_output  TEXT,
    stderr           TEXT,
    compile_output   TEXT,
    memory           VARCHAR(30),
    execution_time   VARCHAR(30),
    sequence_no      INT,
    UNIQUE (submission_id, test_case_id)
);

-- Asynchronous queue record: one job per submission
CREATE TABLE judge_job (
    id               UUID                  PRIMARY KEY DEFAULT gen_random_uuid(),
    submission_id    UUID                  NOT NULL UNIQUE REFERENCES coding_submission(id) ON DELETE CASCADE,
    queue_name       VARCHAR(100)          NOT NULL,
    job_name         VARCHAR(100)          NOT NULL,
    status           judge_job_status_enum NOT NULL DEFAULT 'QUEUED',
    attempts         INT                   NOT NULL DEFAULT 0,
    worker_instance  VARCHAR(100),
    started_at       TIMESTAMPTZ,
    finished_at      TIMESTAMPTZ
);

-- Anti-cheat evidence, kept separate from submission results
CREATE TABLE proctoring_event (
    id               UUID               PRIMARY KEY DEFAULT gen_random_uuid(),
    submission_id    UUID                    REFERENCES coding_submission(id) ON DELETE CASCADE,   -- optional
    test_attempt_id  UUID                     NOT NULL REFERENCES test_assigned_to_candidate(id) ON DELETE CASCADE,
    event_type       violation_type_enum     NOT NULL,
    severity         violation_severity_enum NOT NULL DEFAULT 'LOW',
    metadata         JSONB,
    occurred_at      TIMESTAMPTZ             NOT NULL DEFAULT now()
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
CREATE INDEX idx_candidate_files_candidate     ON candidate_files (candidate_id, file_type);
CREATE INDEX idx_candidate_files_tenant        ON candidate_files (tenant_id);
CREATE INDEX idx_candidate_files_attempt       ON candidate_files (test_attempt_id) WHERE test_attempt_id IS NOT NULL;
CREATE INDEX idx_coding_problem_slug           ON coding_problem (slug);
CREATE INDEX idx_coding_submission_attempt     ON coding_submission (test_attempt_id, submitted_at);
CREATE INDEX idx_coding_submission_candidate   ON coding_submission (candidate_id);
CREATE INDEX idx_coding_submission_problem     ON coding_submission (coding_problem_id);
CREATE INDEX idx_test_case_execution_submission ON test_case_execution (submission_id);
CREATE INDEX idx_proctoring_event_attempt      ON proctoring_event (test_attempt_id, occurred_at);
CREATE INDEX idx_proctoring_event_submission   ON proctoring_event (submission_id) WHERE submission_id IS NOT NULL;

COMMIT;