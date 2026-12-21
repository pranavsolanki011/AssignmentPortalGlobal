"""Contract 3NF schema: enforce constraints, data types, ON DELETE policies, and indexes.

Revision ID: b8c9d0e1f2a3
Revises: a7b8c9d0e1f2
Create Date: 2026-12-16
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "b8c9d0e1f2a3"
down_revision: Union[str, Sequence[str], None] = "a7b8c9d0e1f2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Pre-contract safety assertions (abort transaction if any unmigrated NULLs remain)
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM projects WHERE programme_id IS NULL) THEN
                RAISE EXCEPTION 'Cannot contract: projects.programme_id contains NULL values';
            END IF;
            IF EXISTS (SELECT 1 FROM question_bank WHERE project_id IS NULL) THEN
                RAISE EXCEPTION 'Cannot contract: question_bank.project_id contains NULL values';
            END IF;
            IF EXISTS (SELECT 1 FROM candidate_test_assignment WHERE project_id IS NULL) THEN
                RAISE EXCEPTION 'Cannot contract: candidate_test_assignment.project_id contains NULL values';
            END IF;
            IF EXISTS (SELECT 1 FROM test_assigned_to_candidate WHERE assignment_id IS NULL) THEN
                RAISE EXCEPTION 'Cannot contract: test_assigned_to_candidate.assignment_id contains NULL values';
            END IF;
        END $$;
        """
    )

    # 2. Data type upgrades (TIMESTAMPTZ, NUMERIC(5,2), JSONB, DATE)
    op.execute("ALTER TABLE project_categories ALTER COLUMN weightage TYPE NUMERIC(5, 2) USING ROUND(weightage::numeric, 2)")
    op.execute("ALTER TABLE project_categories ALTER COLUMN created_at TYPE TIMESTAMPTZ USING created_at AT TIME ZONE 'UTC'")
    op.execute("ALTER TABLE employee ALTER COLUMN created_at TYPE TIMESTAMPTZ USING created_at AT TIME ZONE 'UTC'")
    op.execute("ALTER TABLE question_bank ALTER COLUMN options TYPE JSONB USING options::jsonb")
    op.execute("ALTER TABLE question_bank ALTER COLUMN created_at TYPE TIMESTAMPTZ USING created_at AT TIME ZONE 'UTC'")
    op.execute("ALTER TABLE question_bank ALTER COLUMN updated_at TYPE TIMESTAMPTZ USING updated_at AT TIME ZONE 'UTC'")
    op.execute("ALTER TABLE candidate ALTER COLUMN created_at TYPE TIMESTAMPTZ USING created_at AT TIME ZONE 'UTC'")
    op.execute("ALTER TABLE candidate_test_assignment ALTER COLUMN test_link_sent_at TYPE TIMESTAMPTZ USING test_link_sent_at AT TIME ZONE 'UTC'")
    op.execute("ALTER TABLE candidate_test_assignment ALTER COLUMN test_completion_at TYPE TIMESTAMPTZ USING test_completion_at AT TIME ZONE 'UTC'")
    op.execute("ALTER TABLE candidate_test_assignment ALTER COLUMN created_at TYPE TIMESTAMPTZ USING created_at AT TIME ZONE 'UTC'")
    op.execute("ALTER TABLE test_assigned_to_candidate ALTER COLUMN started_at TYPE TIMESTAMPTZ USING started_at AT TIME ZONE 'UTC'")
    op.execute("ALTER TABLE test_assigned_to_candidate ALTER COLUMN submitted_at TYPE TIMESTAMPTZ USING submitted_at AT TIME ZONE 'UTC'")
    op.execute("ALTER TABLE question_assigned_to_candidate ALTER COLUMN submitted_at TYPE TIMESTAMPTZ USING submitted_at AT TIME ZONE 'UTC'")
    op.execute("ALTER TABLE question_assigned_to_candidate ALTER COLUMN created_at TYPE TIMESTAMPTZ USING created_at AT TIME ZONE 'UTC'")
    op.execute("ALTER TABLE test_violation ALTER COLUMN occurred_at TYPE TIMESTAMPTZ USING occurred_at AT TIME ZONE 'UTC'")
    op.execute("ALTER TABLE invitation_audit_log ALTER COLUMN created_at TYPE TIMESTAMPTZ USING created_at AT TIME ZONE 'UTC'")

    # Replace VARCHAR dob with DATE dob
    op.drop_column("candidate", "dob")
    op.alter_column("candidate", "dob_date", new_column_name="dob")

    # 3. Drop redundant / circular columns
    op.drop_column("question_bank", "programme_id")
    op.drop_column("question_bank", "question_category")

    op.drop_column("candidate", "aadhar")
    op.drop_column("candidate", "programme_id")
    op.drop_column("candidate", "project_id")
    op.drop_column("candidate", "test_token")
    op.drop_column("candidate", "test_link_sent_at")
    op.drop_column("candidate", "test_completion_at")
    op.drop_column("candidate", "test_mail_sent_status")

    op.drop_constraint("uq_candidate_programme_project_assignment", "candidate_test_assignment", type_="unique")
    op.drop_column("candidate_test_assignment", "test_id")
    op.drop_column("candidate_test_assignment", "programme_id")

    op.drop_column("test_assigned_to_candidate", "candidate_id")
    op.drop_column("test_assigned_to_candidate", "programme_id")
    op.drop_column("test_assigned_to_candidate", "project_id")

    op.drop_column("invitation_audit_log", "programme_id")
    op.drop_column("invitation_audit_log", "project_id")

    # 4. Enforce NOT NULL, UNIQUE, ON DELETE policies, and CHECK constraints
    op.alter_column("projects", "programme_id", nullable=False)
    op.alter_column("employee", "is_active", nullable=False)
    op.alter_column("question_bank", "project_id", nullable=False)
    op.alter_column("question_bank", "is_active", nullable=False)
    op.alter_column("candidate_test_assignment", "project_id", nullable=False)
    op.alter_column("test_assigned_to_candidate", "assignment_id", nullable=False)

    op.create_unique_constraint(
        "uq_candidate_project_assignment",
        "candidate_test_assignment",
        ["candidate_id", "project_id"],
    )
    op.create_unique_constraint(
        "uq_test_assigned_to_candidate_assignment_id",
        "test_assigned_to_candidate",
        ["assignment_id"],
    )

    # Update FK ON DELETE policies on test_assigned_to_candidate, question_assigned_to_candidate, test_violation
    op.execute(
        """
        ALTER TABLE test_assigned_to_candidate
            DROP CONSTRAINT IF EXISTS fk_test_assigned_to_candidate_assignment_id,
            DROP CONSTRAINT IF EXISTS test_assigned_to_candidate_assignment_id_fkey,
            ADD CONSTRAINT fk_test_assigned_to_candidate_assignment_id
                FOREIGN KEY (assignment_id) REFERENCES candidate_test_assignment(id) ON DELETE CASCADE;

        ALTER TABLE question_assigned_to_candidate
            DROP CONSTRAINT IF EXISTS question_assigned_to_candidate_test_id_fkey,
            ADD CONSTRAINT question_assigned_to_candidate_test_id_fkey
                FOREIGN KEY (test_id) REFERENCES test_assigned_to_candidate(test_id) ON DELETE CASCADE;

        ALTER TABLE question_assigned_to_candidate
            DROP CONSTRAINT IF EXISTS question_assigned_to_candidate_question_id_fkey,
            ADD CONSTRAINT question_assigned_to_candidate_question_id_fkey
                FOREIGN KEY (question_id) REFERENCES question_bank(id) ON DELETE RESTRICT;

        ALTER TABLE test_violation
            DROP CONSTRAINT IF EXISTS test_violation_test_attempt_id_fkey,
            ADD CONSTRAINT test_violation_test_attempt_id_fkey
                FOREIGN KEY (test_attempt_id) REFERENCES test_assigned_to_candidate(test_id) ON DELETE CASCADE;
        """
    )

    # CHECK constraints
    op.create_check_constraint("ck_projects_pass_mark", "projects", "pass_mark >= 0 AND pass_mark <= 100")
    op.create_check_constraint("ck_projects_duration", "projects", "test_duration_minutes > 0")
    op.create_check_constraint("ck_projects_total_questions", "projects", "total_questions > 0")
    op.create_check_constraint(
        "ck_project_categories_weightage",
        "project_categories",
        "weightage IS NULL OR (weightage >= 0 AND weightage <= 100)",
    )
    op.create_check_constraint("ck_question_bank_marks", "question_bank", "marks > 0")
    op.create_check_constraint(
        "ck_question_bank_question_type",
        "question_bank",
        "question_type IN ('objective', 'subjective', 'code')",
    )
    op.create_check_constraint(
        "ck_question_bank_difficulty_level",
        "question_bank",
        "difficulty_level IN ('easy', 'medium', 'hard')",
    )
    op.create_check_constraint(
        "ck_candidate_registration_status",
        "candidate",
        "registration_status IN ('PENDING', 'REGISTERED')",
    )
    op.create_check_constraint(
        "ck_cta_invitation_type",
        "candidate_test_assignment",
        "invitation_type IN ('REGISTRATION_AND_TEST', 'DIRECT_TEST_ACCESS')",
    )
    op.create_check_constraint(
        "ck_cta_status",
        "candidate_test_assignment",
        "status IN ('INVITED', 'IN_PROGRESS', 'COMPLETED')",
    )
    op.create_check_constraint(
        "ck_ial_invitation_type",
        "invitation_audit_log",
        "invitation_type IN ('REGISTRATION_AND_TEST', 'DIRECT_TEST_ACCESS')",
    )
    op.create_check_constraint(
        "ck_ial_status",
        "invitation_audit_log",
        "status IN ('QUEUED', 'SENT', 'FAILED', 'SKIPPED_REGISTERED')",
    )
    op.create_check_constraint(
        "ck_test_attempt_status",
        "test_assigned_to_candidate",
        "status IN ('IN_PROGRESS', 'COMPLETED')",
    )
    op.create_check_constraint(
        "ck_test_attempt_total_questions",
        "test_assigned_to_candidate",
        "total_questions >= 0",
    )
    op.create_check_constraint(
        "ck_test_attempt_answered_questions",
        "test_assigned_to_candidate",
        "answered_questions >= 0 AND answered_questions <= total_questions",
    )
    op.create_check_constraint(
        "ck_qatc_marks_awarded",
        "question_assigned_to_candidate",
        "marks_awarded IS NULL OR marks_awarded >= 0",
    )
    op.create_check_constraint("ck_test_violation_count", "test_violation", "violation_count >= 1")

    # 5. Targeted performance & functional unique indexes
    op.execute("CREATE UNIQUE INDEX IF NOT EXISTS uq_candidate_email_lower ON candidate (LOWER(candidate_email))")
    op.execute("CREATE INDEX IF NOT EXISTS ix_employee_dept_role_active ON employee (department_id, role_id, is_active)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_employee_parent_id ON employee (parent_id)")
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_question_bank_active_project_diff ON question_bank (project_id, difficulty_level) WHERE is_active IS TRUE"
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_cta_employee_created ON candidate_test_assignment (employee_id, created_at DESC, id DESC)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_cta_project_status ON candidate_test_assignment (project_id, status)")
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_test_completed_submitted_at ON test_assigned_to_candidate (submitted_at DESC) WHERE status = 'COMPLETED'"
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_question_assigned_to_candidate_question_id ON question_assigned_to_candidate (question_id)")
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_test_violation_attempt_type_time ON test_violation (test_attempt_id, violation_type, occurred_at DESC)"
    )


def downgrade() -> None:
    raise NotImplementedError(
        "Contract migration cannot be safely downgraded without data loss; restore from pre-migration pg_dump backup."
    )
