--
-- PostgreSQL database dump
--

\restrict 0cwtN2YFiTmMBo1NDgltnY2lOOB5AiOC9JNAo6i9ZMzuaZZCeAQV9emgPgOvnzY

-- Dumped from database version 13.23 (Debian 13.23-1.pgdg13+1)
-- Dumped by pg_dump version 13.23 (Debian 13.23-1.pgdg13+1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: assignment_status_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.assignment_status_enum AS ENUM (
    'PENDING',
    'IN_PROGRESS',
    'COMPLETED',
    'EXPIRED'
);


--
-- Name: candidate_file_type_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.candidate_file_type_enum AS ENUM (
    'PHOTO',
    'RESUME',
    'ID_PROOF',
    'FACE_REFERENCE',
    'ONBOARDING_DOCUMENT',
    'WEBCAM_RECORDING',
    'VIOLATION_SNAPSHOT',
    'OTHER'
);


--
-- Name: coding_visibility_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.coding_visibility_enum AS ENUM (
    'PRIVATE',
    'PUBLIC'
);


--
-- Name: file_upload_status_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.file_upload_status_enum AS ENUM (
    'PENDING',
    'UPLOADED',
    'DELETED'
);


--
-- Name: invitation_event_type_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.invitation_event_type_enum AS ENUM (
    'INVITE_SENT',
    'RESENT',
    'TRANSFERRED',
    'DELETED'
);


--
-- Name: judge_job_status_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.judge_job_status_enum AS ENUM (
    'QUEUED',
    'RUNNING',
    'COMPLETED',
    'FAILED'
);


--
-- Name: judge_result_status_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.judge_result_status_enum AS ENUM (
    'QUEUED',
    'PROCESSING',
    'ACCEPTED',
    'WRONG_ANSWER',
    'TIME_LIMIT_EXCEEDED',
    'COMPILATION_ERROR',
    'RUNTIME_ERROR',
    'INTERNAL_ERROR'
);


--
-- Name: lifecycle_stage_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.lifecycle_stage_enum AS ENUM (
    'INVITED',
    'REGISTERED',
    'TESTED',
    'SELECTED',
    'ONBOARDING',
    'HIRED'
);


--
-- Name: membership_status_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.membership_status_enum AS ENUM (
    'INVITED',
    'ACTIVE',
    'SUSPENDED'
);


--
-- Name: onboarding_status_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.onboarding_status_enum AS ENUM (
    'OFFER_SENT',
    'DOCS_PENDING',
    'VERIFIED',
    'EMP_CODE_ISSUED'
);


--
-- Name: otp_purpose_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.otp_purpose_enum AS ENUM (
    'LOGIN',
    'CANDIDATE_REGISTRATION',
    'INVITE_VERIFICATION',
    'PASSWORD_RESET'
);


--
-- Name: otp_status_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.otp_status_enum AS ENUM (
    'PENDING',
    'VERIFIED',
    'EXPIRED',
    'LOCKED'
);


--
-- Name: platform_role_type_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.platform_role_type_enum AS ENUM (
    'NONE',
    'SUPER_ADMIN',
    'PLATFORM_SUPPORT'
);


--
-- Name: proctoring_review_status_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.proctoring_review_status_enum AS ENUM (
    'CLEAN',
    'FLAGGED',
    'CLEARED',
    'DISQUALIFIED'
);


--
-- Name: question_type_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.question_type_enum AS ENUM (
    'OBJECTIVE',
    'SUBJECTIVE',
    'CODING'
);


--
-- Name: role_code_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.role_code_enum AS ENUM (
    'ORG_ADMIN',
    'TA_ADMIN',
    'QA_ADMIN',
    'MANAGER',
    'LEAD',
    'TA',
    'EVALUATOR'
);


--
-- Name: scope_type_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.scope_type_enum AS ENUM (
    'TENANT',
    'DEPARTMENT',
    'PROGRAMME',
    'PROJECT'
);


--
-- Name: subscription_status_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.subscription_status_enum AS ENUM (
    'ACTIVE',
    'PAST_DUE',
    'CANCELLED'
);


--
-- Name: tenant_status_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.tenant_status_enum AS ENUM (
    'TRIAL',
    'ACTIVE',
    'SUSPENDED'
);


--
-- Name: violation_severity_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.violation_severity_enum AS ENUM (
    'LOW',
    'MEDIUM',
    'HIGH'
);


--
-- Name: violation_type_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.violation_type_enum AS ENUM (
    'TAB_SWITCH',
    'FACE_MISMATCH',
    'EXTENSION',
    'COPY_PASTE',
    'AUDIO_VIDEO'
);


--
-- Name: trg_coding_problem_check_type(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.trg_coding_problem_check_type() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF (SELECT question_type FROM question_bank WHERE id = NEW.question_id) <> 'CODING' THEN
        RAISE EXCEPTION 'question % is not a CODING question', NEW.question_id;
    END IF;
    RETURN NEW;
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: candidate; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.candidate (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    first_name character varying(100) NOT NULL,
    last_name character varying(100),
    email character varying(255) NOT NULL,
    phone character varying(30),
    lifecycle_stage public.lifecycle_stage_enum DEFAULT 'INVITED'::public.lifecycle_stage_enum NOT NULL
);


--
-- Name: candidate_files; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.candidate_files (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    candidate_id uuid NOT NULL,
    test_attempt_id uuid,
    file_type public.candidate_file_type_enum NOT NULL,
    object_key character varying(500) NOT NULL,
    original_filename character varying(255),
    content_type character varying(100),
    size_bytes bigint,
    upload_status public.file_upload_status_enum DEFAULT 'PENDING'::public.file_upload_status_enum NOT NULL,
    is_current boolean DEFAULT true NOT NULL,
    uploaded_by_employee_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT candidate_files_check CHECK (((file_type = ANY (ARRAY['WEBCAM_RECORDING'::public.candidate_file_type_enum, 'VIOLATION_SNAPSHOT'::public.candidate_file_type_enum])) = (test_attempt_id IS NOT NULL)))
);


--
-- Name: candidate_onboarding; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.candidate_onboarding (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    candidate_id uuid NOT NULL,
    managed_by_employee_id uuid,
    onboarding_status public.onboarding_status_enum DEFAULT 'OFFER_SENT'::public.onboarding_status_enum NOT NULL
);


--
-- Name: candidate_test_assignment; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.candidate_test_assignment (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    candidate_id uuid NOT NULL,
    project_id uuid,
    invited_by_employee_id uuid,
    invite_token character varying(100) NOT NULL,
    status public.assignment_status_enum DEFAULT 'PENDING'::public.assignment_status_enum NOT NULL
);


--
-- Name: coding_language_support; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.coding_language_support (
    coding_problem_id uuid NOT NULL,
    language_id uuid NOT NULL,
    is_active boolean DEFAULT true NOT NULL
);


--
-- Name: coding_problem; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.coding_problem (
    question_id uuid NOT NULL,
    slug character varying(150) NOT NULL,
    description_md text NOT NULL,
    constraints text,
    examples jsonb,
    starter_code jsonb,
    reference_solution jsonb,
    visibility public.coding_visibility_enum DEFAULT 'PRIVATE'::public.coding_visibility_enum NOT NULL,
    time_limit_config character varying(50),
    memory_limit_config character varying(50)
);


--
-- Name: coding_submission; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.coding_submission (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    test_attempt_id uuid NOT NULL,
    question_assigned_id uuid,
    candidate_id uuid NOT NULL,
    coding_problem_id uuid NOT NULL,
    language_id uuid NOT NULL,
    source_code text NOT NULL,
    status public.judge_result_status_enum DEFAULT 'QUEUED'::public.judge_result_status_enum NOT NULL,
    score double precision,
    passed boolean,
    total_passed integer DEFAULT 0 NOT NULL,
    total_test_cases integer DEFAULT 0 NOT NULL,
    stdout text,
    stderr text,
    compile_output text,
    memory character varying(30),
    execution_time character varying(30),
    submitted_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: coding_test_case; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.coding_test_case (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    coding_problem_id uuid NOT NULL,
    sequence_no integer NOT NULL,
    stdin text,
    expected_output text NOT NULL,
    is_hidden boolean DEFAULT true NOT NULL,
    weight integer DEFAULT 1 NOT NULL,
    timeout_ms integer DEFAULT 2000 NOT NULL
);


--
-- Name: departments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.departments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    name character varying(150) NOT NULL
);


--
-- Name: employee; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employee (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    employee_code character varying(50) NOT NULL,
    full_name character varying(200) NOT NULL,
    email character varying(255) NOT NULL,
    department_id uuid,
    parent_id uuid
);


--
-- Name: invitation_audit_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invitation_audit_log (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    candidate_id uuid NOT NULL,
    assignment_id uuid,
    event_type public.invitation_event_type_enum NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: judge_job; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.judge_job (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    submission_id uuid NOT NULL,
    queue_name character varying(100) NOT NULL,
    job_name character varying(100) NOT NULL,
    status public.judge_job_status_enum DEFAULT 'QUEUED'::public.judge_job_status_enum NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    worker_instance character varying(100),
    started_at timestamp with time zone,
    finished_at timestamp with time zone
);


--
-- Name: language; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.language (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(30) NOT NULL,
    name character varying(100) NOT NULL,
    judge0_language_id integer NOT NULL,
    is_active boolean DEFAULT true NOT NULL
);


--
-- Name: otp_challenges; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.otp_challenges (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    candidate_id uuid,
    purpose public.otp_purpose_enum NOT NULL,
    otp_hash character varying(255) NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    status public.otp_status_enum DEFAULT 'PENDING'::public.otp_status_enum NOT NULL,
    CONSTRAINT otp_challenges_check CHECK (((user_id IS NOT NULL) OR (candidate_id IS NOT NULL)))
);


--
-- Name: permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.permissions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(100) NOT NULL,
    module character varying(50) NOT NULL
);


--
-- Name: platform_audit_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.platform_audit_log (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    actor_user_id uuid,
    target_tenant_id uuid,
    action character varying(100) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: proctoring_event; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.proctoring_event (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    submission_id uuid,
    test_attempt_id uuid NOT NULL,
    event_type public.violation_type_enum NOT NULL,
    severity public.violation_severity_enum DEFAULT 'LOW'::public.violation_severity_enum NOT NULL,
    metadata jsonb,
    occurred_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: programmes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.programmes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    department_id uuid NOT NULL,
    name character varying(150) NOT NULL
);


--
-- Name: project_categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    category_id uuid NOT NULL,
    weightage double precision DEFAULT 0 NOT NULL
);


--
-- Name: projects; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.projects (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    programme_id uuid NOT NULL,
    name character varying(150) NOT NULL,
    pass_mark integer DEFAULT 0 NOT NULL,
    test_duration_minutes integer DEFAULT 60 NOT NULL,
    total_questions integer DEFAULT 0 NOT NULL
);


--
-- Name: question_assigned_to_candidate; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.question_assigned_to_candidate (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    test_attempt_id uuid NOT NULL,
    question_id uuid NOT NULL,
    candidate_response text,
    final_marks_awarded double precision,
    ai_suggested_score double precision,
    ai_evaluation_feedback text,
    graded_by_employee_id uuid,
    graded_at timestamp with time zone
);


--
-- Name: question_bank; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.question_bank (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid,
    category_id uuid NOT NULL,
    question_type public.question_type_enum NOT NULL,
    difficulty character varying(20),
    question_text text NOT NULL,
    options jsonb,
    correct_answer text,
    marks integer DEFAULT 1 NOT NULL,
    metadata jsonb
);


--
-- Name: question_categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.question_categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid,
    display_name character varying(150) NOT NULL
);


--
-- Name: role_permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.role_permissions (
    role_id uuid NOT NULL,
    permission_id uuid NOT NULL
);


--
-- Name: roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid,
    code public.role_code_enum NOT NULL,
    name character varying(100) NOT NULL
);


--
-- Name: subscription_plans; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.subscription_plans (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(30) NOT NULL,
    name character varying(100) NOT NULL,
    max_org_admins integer DEFAULT 0 NOT NULL,
    max_quizzer_users integer DEFAULT 0 NOT NULL,
    max_candidate_onboardings integer
);


--
-- Name: tenant_memberships; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tenant_memberships (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    user_id uuid NOT NULL,
    employee_id uuid,
    is_org_admin boolean DEFAULT false NOT NULL,
    status public.membership_status_enum DEFAULT 'INVITED'::public.membership_status_enum NOT NULL
);


--
-- Name: tenant_subscriptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tenant_subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    plan_id uuid NOT NULL,
    status public.subscription_status_enum DEFAULT 'ACTIVE'::public.subscription_status_enum NOT NULL,
    expires_at timestamp with time zone
);


--
-- Name: tenants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tenants (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    slug character varying(100) NOT NULL,
    name character varying(200) NOT NULL,
    status public.tenant_status_enum DEFAULT 'TRIAL'::public.tenant_status_enum NOT NULL
);


--
-- Name: test_assigned_to_candidate; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.test_assigned_to_candidate (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    assignment_id uuid NOT NULL,
    attempt_number integer DEFAULT 1 NOT NULL,
    total_score double precision,
    passed boolean,
    proctoring_review_status public.proctoring_review_status_enum DEFAULT 'CLEAN'::public.proctoring_review_status_enum NOT NULL
);


--
-- Name: test_case_execution; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.test_case_execution (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    submission_id uuid NOT NULL,
    test_case_id uuid NOT NULL,
    judge0_token character varying(100),
    status public.judge_result_status_enum DEFAULT 'QUEUED'::public.judge_result_status_enum NOT NULL,
    passed boolean,
    actual_output text,
    expected_output text,
    stderr text,
    compile_output text,
    memory character varying(30),
    execution_time character varying(30),
    sequence_no integer
);


--
-- Name: test_violation; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.test_violation (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    test_attempt_id uuid NOT NULL,
    violation_type public.violation_type_enum NOT NULL,
    severity public.violation_severity_enum DEFAULT 'LOW'::public.violation_severity_enum NOT NULL,
    snapshot_file_id uuid
);


--
-- Name: user_role_assignments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_role_assignments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    membership_id uuid NOT NULL,
    role_id uuid NOT NULL,
    scope_type public.scope_type_enum DEFAULT 'TENANT'::public.scope_type_enum NOT NULL,
    department_id uuid,
    programme_id uuid,
    project_id uuid
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email character varying(255) NOT NULL,
    password_hash character varying(255) NOT NULL,
    full_name character varying(200) NOT NULL,
    platform_role public.platform_role_type_enum DEFAULT 'NONE'::public.platform_role_type_enum NOT NULL,
    otp_enabled boolean DEFAULT false NOT NULL
);


--
-- Name: candidate_files candidate_files_object_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.candidate_files
    ADD CONSTRAINT candidate_files_object_key_key UNIQUE (object_key);


--
-- Name: candidate_files candidate_files_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.candidate_files
    ADD CONSTRAINT candidate_files_pkey PRIMARY KEY (id);


--
-- Name: candidate_onboarding candidate_onboarding_candidate_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.candidate_onboarding
    ADD CONSTRAINT candidate_onboarding_candidate_id_key UNIQUE (candidate_id);


--
-- Name: candidate_onboarding candidate_onboarding_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.candidate_onboarding
    ADD CONSTRAINT candidate_onboarding_pkey PRIMARY KEY (id);


--
-- Name: candidate candidate_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.candidate
    ADD CONSTRAINT candidate_pkey PRIMARY KEY (id);


--
-- Name: candidate candidate_tenant_id_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.candidate
    ADD CONSTRAINT candidate_tenant_id_email_key UNIQUE (tenant_id, email);


--
-- Name: candidate_test_assignment candidate_test_assignment_invite_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.candidate_test_assignment
    ADD CONSTRAINT candidate_test_assignment_invite_token_key UNIQUE (invite_token);


--
-- Name: candidate_test_assignment candidate_test_assignment_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.candidate_test_assignment
    ADD CONSTRAINT candidate_test_assignment_pkey PRIMARY KEY (id);


--
-- Name: coding_language_support coding_language_support_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coding_language_support
    ADD CONSTRAINT coding_language_support_pkey PRIMARY KEY (coding_problem_id, language_id);


--
-- Name: coding_problem coding_problem_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coding_problem
    ADD CONSTRAINT coding_problem_pkey PRIMARY KEY (question_id);


--
-- Name: coding_submission coding_submission_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coding_submission
    ADD CONSTRAINT coding_submission_pkey PRIMARY KEY (id);


--
-- Name: coding_test_case coding_test_case_coding_problem_id_sequence_no_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coding_test_case
    ADD CONSTRAINT coding_test_case_coding_problem_id_sequence_no_key UNIQUE (coding_problem_id, sequence_no);


--
-- Name: coding_test_case coding_test_case_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coding_test_case
    ADD CONSTRAINT coding_test_case_pkey PRIMARY KEY (id);


--
-- Name: departments departments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.departments
    ADD CONSTRAINT departments_pkey PRIMARY KEY (id);


--
-- Name: departments departments_tenant_id_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.departments
    ADD CONSTRAINT departments_tenant_id_name_key UNIQUE (tenant_id, name);


--
-- Name: employee employee_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee
    ADD CONSTRAINT employee_pkey PRIMARY KEY (id);


--
-- Name: employee employee_tenant_id_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee
    ADD CONSTRAINT employee_tenant_id_email_key UNIQUE (tenant_id, email);


--
-- Name: employee employee_tenant_id_employee_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee
    ADD CONSTRAINT employee_tenant_id_employee_code_key UNIQUE (tenant_id, employee_code);


--
-- Name: invitation_audit_log invitation_audit_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invitation_audit_log
    ADD CONSTRAINT invitation_audit_log_pkey PRIMARY KEY (id);


--
-- Name: judge_job judge_job_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.judge_job
    ADD CONSTRAINT judge_job_pkey PRIMARY KEY (id);


--
-- Name: judge_job judge_job_submission_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.judge_job
    ADD CONSTRAINT judge_job_submission_id_key UNIQUE (submission_id);


--
-- Name: language language_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.language
    ADD CONSTRAINT language_code_key UNIQUE (code);


--
-- Name: language language_judge0_language_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.language
    ADD CONSTRAINT language_judge0_language_id_key UNIQUE (judge0_language_id);


--
-- Name: language language_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.language
    ADD CONSTRAINT language_pkey PRIMARY KEY (id);


--
-- Name: otp_challenges otp_challenges_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.otp_challenges
    ADD CONSTRAINT otp_challenges_pkey PRIMARY KEY (id);


--
-- Name: permissions permissions_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permissions
    ADD CONSTRAINT permissions_code_key UNIQUE (code);


--
-- Name: permissions permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permissions
    ADD CONSTRAINT permissions_pkey PRIMARY KEY (id);


--
-- Name: platform_audit_log platform_audit_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_audit_log
    ADD CONSTRAINT platform_audit_log_pkey PRIMARY KEY (id);


--
-- Name: proctoring_event proctoring_event_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proctoring_event
    ADD CONSTRAINT proctoring_event_pkey PRIMARY KEY (id);


--
-- Name: programmes programmes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.programmes
    ADD CONSTRAINT programmes_pkey PRIMARY KEY (id);


--
-- Name: programmes programmes_tenant_id_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.programmes
    ADD CONSTRAINT programmes_tenant_id_name_key UNIQUE (tenant_id, name);


--
-- Name: project_categories project_categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_categories
    ADD CONSTRAINT project_categories_pkey PRIMARY KEY (id);


--
-- Name: project_categories project_categories_project_id_category_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_categories
    ADD CONSTRAINT project_categories_project_id_category_id_key UNIQUE (project_id, category_id);


--
-- Name: projects projects_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_pkey PRIMARY KEY (id);


--
-- Name: projects projects_tenant_id_programme_id_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_tenant_id_programme_id_name_key UNIQUE (tenant_id, programme_id, name);


--
-- Name: question_assigned_to_candidate question_assigned_to_candidate_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.question_assigned_to_candidate
    ADD CONSTRAINT question_assigned_to_candidate_pkey PRIMARY KEY (id);


--
-- Name: question_assigned_to_candidate question_assigned_to_candidate_test_attempt_id_question_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.question_assigned_to_candidate
    ADD CONSTRAINT question_assigned_to_candidate_test_attempt_id_question_id_key UNIQUE (test_attempt_id, question_id);


--
-- Name: question_bank question_bank_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.question_bank
    ADD CONSTRAINT question_bank_pkey PRIMARY KEY (id);


--
-- Name: question_categories question_categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.question_categories
    ADD CONSTRAINT question_categories_pkey PRIMARY KEY (id);


--
-- Name: role_permissions role_permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_pkey PRIMARY KEY (role_id, permission_id);


--
-- Name: roles roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_pkey PRIMARY KEY (id);


--
-- Name: subscription_plans subscription_plans_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subscription_plans
    ADD CONSTRAINT subscription_plans_code_key UNIQUE (code);


--
-- Name: subscription_plans subscription_plans_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subscription_plans
    ADD CONSTRAINT subscription_plans_pkey PRIMARY KEY (id);


--
-- Name: tenant_memberships tenant_memberships_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_memberships
    ADD CONSTRAINT tenant_memberships_pkey PRIMARY KEY (id);


--
-- Name: tenant_memberships tenant_memberships_tenant_id_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_memberships
    ADD CONSTRAINT tenant_memberships_tenant_id_user_id_key UNIQUE (tenant_id, user_id);


--
-- Name: tenant_subscriptions tenant_subscriptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_subscriptions
    ADD CONSTRAINT tenant_subscriptions_pkey PRIMARY KEY (id);


--
-- Name: tenants tenants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenants
    ADD CONSTRAINT tenants_pkey PRIMARY KEY (id);


--
-- Name: tenants tenants_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenants
    ADD CONSTRAINT tenants_slug_key UNIQUE (slug);


--
-- Name: test_assigned_to_candidate test_assigned_to_candidate_assignment_id_attempt_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_assigned_to_candidate
    ADD CONSTRAINT test_assigned_to_candidate_assignment_id_attempt_number_key UNIQUE (assignment_id, attempt_number);


--
-- Name: test_assigned_to_candidate test_assigned_to_candidate_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_assigned_to_candidate
    ADD CONSTRAINT test_assigned_to_candidate_pkey PRIMARY KEY (id);


--
-- Name: test_case_execution test_case_execution_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_case_execution
    ADD CONSTRAINT test_case_execution_pkey PRIMARY KEY (id);


--
-- Name: test_case_execution test_case_execution_submission_id_test_case_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_case_execution
    ADD CONSTRAINT test_case_execution_submission_id_test_case_id_key UNIQUE (submission_id, test_case_id);


--
-- Name: test_violation test_violation_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_violation
    ADD CONSTRAINT test_violation_pkey PRIMARY KEY (id);


--
-- Name: user_role_assignments user_role_assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_role_assignments
    ADD CONSTRAINT user_role_assignments_pkey PRIMARY KEY (id);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: idx_assignment_candidate; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_assignment_candidate ON public.candidate_test_assignment USING btree (candidate_id);


--
-- Name: idx_attempt_assignment; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_attempt_assignment ON public.test_assigned_to_candidate USING btree (assignment_id);


--
-- Name: idx_candidate_files_attempt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_candidate_files_attempt ON public.candidate_files USING btree (test_attempt_id) WHERE (test_attempt_id IS NOT NULL);


--
-- Name: idx_candidate_files_candidate; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_candidate_files_candidate ON public.candidate_files USING btree (candidate_id, file_type);


--
-- Name: idx_candidate_files_tenant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_candidate_files_tenant ON public.candidate_files USING btree (tenant_id);


--
-- Name: idx_coding_problem_slug; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_coding_problem_slug ON public.coding_problem USING btree (slug);


--
-- Name: idx_coding_submission_attempt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_coding_submission_attempt ON public.coding_submission USING btree (test_attempt_id, submitted_at);


--
-- Name: idx_coding_submission_candidate; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_coding_submission_candidate ON public.coding_submission USING btree (candidate_id);


--
-- Name: idx_coding_submission_problem; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_coding_submission_problem ON public.coding_submission USING btree (coding_problem_id);


--
-- Name: idx_employee_department; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_employee_department ON public.employee USING btree (department_id);


--
-- Name: idx_employee_parent; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_employee_parent ON public.employee USING btree (parent_id);


--
-- Name: idx_invitation_log_candidate; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_invitation_log_candidate ON public.invitation_audit_log USING btree (candidate_id);


--
-- Name: idx_memberships_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_memberships_user ON public.tenant_memberships USING btree (user_id);


--
-- Name: idx_otp_candidate; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_otp_candidate ON public.otp_challenges USING btree (candidate_id, status);


--
-- Name: idx_otp_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_otp_user ON public.otp_challenges USING btree (user_id, status);


--
-- Name: idx_platform_audit_log_tenant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_platform_audit_log_tenant ON public.platform_audit_log USING btree (target_tenant_id, created_at);


--
-- Name: idx_proctoring_event_attempt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_proctoring_event_attempt ON public.proctoring_event USING btree (test_attempt_id, occurred_at);


--
-- Name: idx_proctoring_event_submission; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_proctoring_event_submission ON public.proctoring_event USING btree (submission_id) WHERE (submission_id IS NOT NULL);


--
-- Name: idx_programmes_department; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_programmes_department ON public.programmes USING btree (department_id);


--
-- Name: idx_projects_programme; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_projects_programme ON public.projects USING btree (programme_id);


--
-- Name: idx_qatc_attempt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_qatc_attempt ON public.question_assigned_to_candidate USING btree (test_attempt_id);


--
-- Name: idx_qatc_ungraded; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_qatc_ungraded ON public.question_assigned_to_candidate USING btree (graded_at) WHERE (graded_at IS NULL);


--
-- Name: idx_question_bank_tenant_category; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_question_bank_tenant_category ON public.question_bank USING btree (tenant_id, category_id);


--
-- Name: idx_question_bank_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_question_bank_type ON public.question_bank USING btree (question_type);


--
-- Name: idx_tenant_subscriptions_tenant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tenant_subscriptions_tenant ON public.tenant_subscriptions USING btree (tenant_id);


--
-- Name: idx_test_case_execution_submission; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_test_case_execution_submission ON public.test_case_execution USING btree (submission_id);


--
-- Name: idx_user_role_assignments_member; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_role_assignments_member ON public.user_role_assignments USING btree (membership_id);


--
-- Name: idx_violation_attempt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_violation_attempt ON public.test_violation USING btree (test_attempt_id);


--
-- Name: uq_candidate_files_current; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_candidate_files_current ON public.candidate_files USING btree (candidate_id, file_type) WHERE (is_current AND (file_type = ANY (ARRAY['PHOTO'::public.candidate_file_type_enum, 'RESUME'::public.candidate_file_type_enum, 'FACE_REFERENCE'::public.candidate_file_type_enum])));


--
-- Name: uq_question_categories_tenant_name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_question_categories_tenant_name ON public.question_categories USING btree (COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid), display_name);


--
-- Name: uq_roles_tenant_code; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_roles_tenant_code ON public.roles USING btree (COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid), code);


--
-- Name: coding_problem coding_problem_check_type; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER coding_problem_check_type BEFORE INSERT OR UPDATE OF question_id ON public.coding_problem FOR EACH ROW EXECUTE FUNCTION public.trg_coding_problem_check_type();


--
-- Name: candidate_files candidate_files_candidate_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.candidate_files
    ADD CONSTRAINT candidate_files_candidate_id_fkey FOREIGN KEY (candidate_id) REFERENCES public.candidate(id) ON DELETE CASCADE;


--
-- Name: candidate_files candidate_files_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.candidate_files
    ADD CONSTRAINT candidate_files_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: candidate_files candidate_files_test_attempt_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.candidate_files
    ADD CONSTRAINT candidate_files_test_attempt_id_fkey FOREIGN KEY (test_attempt_id) REFERENCES public.test_assigned_to_candidate(id) ON DELETE CASCADE;


--
-- Name: candidate_files candidate_files_uploaded_by_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.candidate_files
    ADD CONSTRAINT candidate_files_uploaded_by_employee_id_fkey FOREIGN KEY (uploaded_by_employee_id) REFERENCES public.employee(id) ON DELETE SET NULL;


--
-- Name: candidate_onboarding candidate_onboarding_candidate_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.candidate_onboarding
    ADD CONSTRAINT candidate_onboarding_candidate_id_fkey FOREIGN KEY (candidate_id) REFERENCES public.candidate(id) ON DELETE CASCADE;


--
-- Name: candidate_onboarding candidate_onboarding_managed_by_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.candidate_onboarding
    ADD CONSTRAINT candidate_onboarding_managed_by_employee_id_fkey FOREIGN KEY (managed_by_employee_id) REFERENCES public.employee(id) ON DELETE SET NULL;


--
-- Name: candidate candidate_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.candidate
    ADD CONSTRAINT candidate_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: candidate_test_assignment candidate_test_assignment_candidate_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.candidate_test_assignment
    ADD CONSTRAINT candidate_test_assignment_candidate_id_fkey FOREIGN KEY (candidate_id) REFERENCES public.candidate(id) ON DELETE CASCADE;


--
-- Name: candidate_test_assignment candidate_test_assignment_invited_by_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.candidate_test_assignment
    ADD CONSTRAINT candidate_test_assignment_invited_by_employee_id_fkey FOREIGN KEY (invited_by_employee_id) REFERENCES public.employee(id) ON DELETE SET NULL;


--
-- Name: candidate_test_assignment candidate_test_assignment_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.candidate_test_assignment
    ADD CONSTRAINT candidate_test_assignment_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;


--
-- Name: coding_language_support coding_language_support_coding_problem_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coding_language_support
    ADD CONSTRAINT coding_language_support_coding_problem_id_fkey FOREIGN KEY (coding_problem_id) REFERENCES public.coding_problem(question_id) ON DELETE CASCADE;


--
-- Name: coding_language_support coding_language_support_language_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coding_language_support
    ADD CONSTRAINT coding_language_support_language_id_fkey FOREIGN KEY (language_id) REFERENCES public.language(id) ON DELETE CASCADE;


--
-- Name: coding_problem coding_problem_question_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coding_problem
    ADD CONSTRAINT coding_problem_question_id_fkey FOREIGN KEY (question_id) REFERENCES public.question_bank(id) ON DELETE CASCADE;


--
-- Name: coding_submission coding_submission_candidate_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coding_submission
    ADD CONSTRAINT coding_submission_candidate_id_fkey FOREIGN KEY (candidate_id) REFERENCES public.candidate(id) ON DELETE CASCADE;


--
-- Name: coding_submission coding_submission_coding_problem_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coding_submission
    ADD CONSTRAINT coding_submission_coding_problem_id_fkey FOREIGN KEY (coding_problem_id) REFERENCES public.coding_problem(question_id);


--
-- Name: coding_submission coding_submission_language_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coding_submission
    ADD CONSTRAINT coding_submission_language_id_fkey FOREIGN KEY (language_id) REFERENCES public.language(id);


--
-- Name: coding_submission coding_submission_question_assigned_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coding_submission
    ADD CONSTRAINT coding_submission_question_assigned_id_fkey FOREIGN KEY (question_assigned_id) REFERENCES public.question_assigned_to_candidate(id) ON DELETE SET NULL;


--
-- Name: coding_submission coding_submission_test_attempt_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coding_submission
    ADD CONSTRAINT coding_submission_test_attempt_id_fkey FOREIGN KEY (test_attempt_id) REFERENCES public.test_assigned_to_candidate(id) ON DELETE CASCADE;


--
-- Name: coding_test_case coding_test_case_coding_problem_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coding_test_case
    ADD CONSTRAINT coding_test_case_coding_problem_id_fkey FOREIGN KEY (coding_problem_id) REFERENCES public.coding_problem(question_id) ON DELETE CASCADE;


--
-- Name: departments departments_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.departments
    ADD CONSTRAINT departments_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: employee employee_department_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee
    ADD CONSTRAINT employee_department_id_fkey FOREIGN KEY (department_id) REFERENCES public.departments(id) ON DELETE SET NULL;


--
-- Name: employee employee_parent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee
    ADD CONSTRAINT employee_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.employee(id) ON DELETE SET NULL;


--
-- Name: employee employee_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee
    ADD CONSTRAINT employee_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: invitation_audit_log invitation_audit_log_assignment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invitation_audit_log
    ADD CONSTRAINT invitation_audit_log_assignment_id_fkey FOREIGN KEY (assignment_id) REFERENCES public.candidate_test_assignment(id) ON DELETE SET NULL;


--
-- Name: invitation_audit_log invitation_audit_log_candidate_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invitation_audit_log
    ADD CONSTRAINT invitation_audit_log_candidate_id_fkey FOREIGN KEY (candidate_id) REFERENCES public.candidate(id) ON DELETE CASCADE;


--
-- Name: judge_job judge_job_submission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.judge_job
    ADD CONSTRAINT judge_job_submission_id_fkey FOREIGN KEY (submission_id) REFERENCES public.coding_submission(id) ON DELETE CASCADE;


--
-- Name: otp_challenges otp_challenges_candidate_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.otp_challenges
    ADD CONSTRAINT otp_challenges_candidate_id_fkey FOREIGN KEY (candidate_id) REFERENCES public.candidate(id) ON DELETE CASCADE;


--
-- Name: otp_challenges otp_challenges_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.otp_challenges
    ADD CONSTRAINT otp_challenges_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: platform_audit_log platform_audit_log_actor_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_audit_log
    ADD CONSTRAINT platform_audit_log_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: platform_audit_log platform_audit_log_target_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_audit_log
    ADD CONSTRAINT platform_audit_log_target_tenant_id_fkey FOREIGN KEY (target_tenant_id) REFERENCES public.tenants(id) ON DELETE SET NULL;


--
-- Name: proctoring_event proctoring_event_submission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proctoring_event
    ADD CONSTRAINT proctoring_event_submission_id_fkey FOREIGN KEY (submission_id) REFERENCES public.coding_submission(id) ON DELETE CASCADE;


--
-- Name: proctoring_event proctoring_event_test_attempt_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.proctoring_event
    ADD CONSTRAINT proctoring_event_test_attempt_id_fkey FOREIGN KEY (test_attempt_id) REFERENCES public.test_assigned_to_candidate(id) ON DELETE CASCADE;


--
-- Name: programmes programmes_department_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.programmes
    ADD CONSTRAINT programmes_department_id_fkey FOREIGN KEY (department_id) REFERENCES public.departments(id) ON DELETE CASCADE;


--
-- Name: programmes programmes_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.programmes
    ADD CONSTRAINT programmes_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: project_categories project_categories_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_categories
    ADD CONSTRAINT project_categories_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.question_categories(id) ON DELETE CASCADE;


--
-- Name: project_categories project_categories_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_categories
    ADD CONSTRAINT project_categories_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;


--
-- Name: projects projects_programme_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_programme_id_fkey FOREIGN KEY (programme_id) REFERENCES public.programmes(id) ON DELETE CASCADE;


--
-- Name: projects projects_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: question_assigned_to_candidate question_assigned_to_candidate_graded_by_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.question_assigned_to_candidate
    ADD CONSTRAINT question_assigned_to_candidate_graded_by_employee_id_fkey FOREIGN KEY (graded_by_employee_id) REFERENCES public.employee(id) ON DELETE SET NULL;


--
-- Name: question_assigned_to_candidate question_assigned_to_candidate_question_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.question_assigned_to_candidate
    ADD CONSTRAINT question_assigned_to_candidate_question_id_fkey FOREIGN KEY (question_id) REFERENCES public.question_bank(id);


--
-- Name: question_assigned_to_candidate question_assigned_to_candidate_test_attempt_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.question_assigned_to_candidate
    ADD CONSTRAINT question_assigned_to_candidate_test_attempt_id_fkey FOREIGN KEY (test_attempt_id) REFERENCES public.test_assigned_to_candidate(id) ON DELETE CASCADE;


--
-- Name: question_bank question_bank_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.question_bank
    ADD CONSTRAINT question_bank_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.question_categories(id);


--
-- Name: question_bank question_bank_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.question_bank
    ADD CONSTRAINT question_bank_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: question_categories question_categories_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.question_categories
    ADD CONSTRAINT question_categories_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: role_permissions role_permissions_permission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_permission_id_fkey FOREIGN KEY (permission_id) REFERENCES public.permissions(id) ON DELETE CASCADE;


--
-- Name: role_permissions role_permissions_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.roles(id) ON DELETE CASCADE;


--
-- Name: roles roles_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: tenant_memberships tenant_memberships_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_memberships
    ADD CONSTRAINT tenant_memberships_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employee(id) ON DELETE SET NULL;


--
-- Name: tenant_memberships tenant_memberships_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_memberships
    ADD CONSTRAINT tenant_memberships_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: tenant_memberships tenant_memberships_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_memberships
    ADD CONSTRAINT tenant_memberships_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: tenant_subscriptions tenant_subscriptions_plan_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_subscriptions
    ADD CONSTRAINT tenant_subscriptions_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES public.subscription_plans(id);


--
-- Name: tenant_subscriptions tenant_subscriptions_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_subscriptions
    ADD CONSTRAINT tenant_subscriptions_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: test_assigned_to_candidate test_assigned_to_candidate_assignment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_assigned_to_candidate
    ADD CONSTRAINT test_assigned_to_candidate_assignment_id_fkey FOREIGN KEY (assignment_id) REFERENCES public.candidate_test_assignment(id) ON DELETE CASCADE;


--
-- Name: test_case_execution test_case_execution_submission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_case_execution
    ADD CONSTRAINT test_case_execution_submission_id_fkey FOREIGN KEY (submission_id) REFERENCES public.coding_submission(id) ON DELETE CASCADE;


--
-- Name: test_case_execution test_case_execution_test_case_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_case_execution
    ADD CONSTRAINT test_case_execution_test_case_id_fkey FOREIGN KEY (test_case_id) REFERENCES public.coding_test_case(id);


--
-- Name: test_violation test_violation_snapshot_file_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_violation
    ADD CONSTRAINT test_violation_snapshot_file_id_fkey FOREIGN KEY (snapshot_file_id) REFERENCES public.candidate_files(id) ON DELETE SET NULL;


--
-- Name: test_violation test_violation_test_attempt_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_violation
    ADD CONSTRAINT test_violation_test_attempt_id_fkey FOREIGN KEY (test_attempt_id) REFERENCES public.test_assigned_to_candidate(id) ON DELETE CASCADE;


--
-- Name: user_role_assignments user_role_assignments_department_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_role_assignments
    ADD CONSTRAINT user_role_assignments_department_id_fkey FOREIGN KEY (department_id) REFERENCES public.departments(id) ON DELETE CASCADE;


--
-- Name: user_role_assignments user_role_assignments_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_role_assignments
    ADD CONSTRAINT user_role_assignments_membership_id_fkey FOREIGN KEY (membership_id) REFERENCES public.tenant_memberships(id) ON DELETE CASCADE;


--
-- Name: user_role_assignments user_role_assignments_programme_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_role_assignments
    ADD CONSTRAINT user_role_assignments_programme_id_fkey FOREIGN KEY (programme_id) REFERENCES public.programmes(id) ON DELETE CASCADE;


--
-- Name: user_role_assignments user_role_assignments_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_role_assignments
    ADD CONSTRAINT user_role_assignments_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;


--
-- Name: user_role_assignments user_role_assignments_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_role_assignments
    ADD CONSTRAINT user_role_assignments_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.roles(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict 0cwtN2YFiTmMBo1NDgltnY2lOOB5AiOC9JNAo6i9ZMzuaZZCeAQV9emgPgOvnzY

