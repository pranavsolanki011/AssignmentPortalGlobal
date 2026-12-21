"""Expand 3NF schema and backfill historical data safely.

Revision ID: a7b8c9d0e1f2
Revises: f4c5d6e7f8a9
Create Date: 2026-12-16
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a7b8c9d0e1f2"
down_revision: Union[str, Sequence[str], None] = "f4c5d6e7f8a9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Expand: add new columns (all nullable during backfill)
    op.add_column("employee", sa.Column("deactivated_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("candidate", sa.Column("registration_token_expires_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("candidate", sa.Column("dob_date", sa.Date(), nullable=True))
    op.add_column(
        "question_bank",
        sa.Column(
            "category_id",
            sa.Integer(),
            sa.ForeignKey("project_categories.id", ondelete="RESTRICT"),
            nullable=True,
        ),
    )
    op.add_column(
        "invitation_audit_log",
        sa.Column(
            "assignment_id",
            sa.Integer(),
            sa.ForeignKey("candidate_test_assignment.id", ondelete="CASCADE"),
            nullable=True,
        ),
    )

    # 2. Normalize employee.is_active
    op.execute("UPDATE employee SET is_active = TRUE WHERE is_active IS NULL")

    # 2b. Backfill any legacy project_id IS NULL on question_bank and candidate_test_assignment
    # using the programme's primary (lowest-id) project so no questions or assignments are lost.
    op.execute(
        """
        UPDATE question_bank q
        SET project_id = (
            SELECT MIN(p.id) FROM projects p WHERE p.programme_id = q.programme_id
        )
        WHERE q.project_id IS NULL
          AND EXISTS (SELECT 1 FROM projects p WHERE p.programme_id = q.programme_id)
        """
    )
    op.execute(
        """
        UPDATE candidate_test_assignment a
        SET project_id = (
            SELECT MIN(p.id) FROM projects p WHERE p.programme_id = a.programme_id
        )
        WHERE a.project_id IS NULL
          AND EXISTS (SELECT 1 FROM projects p WHERE p.programme_id = a.programme_id)
          AND NOT EXISTS (
              SELECT 1
              FROM candidate_test_assignment existing
              WHERE existing.candidate_id = a.candidate_id
                AND existing.project_id = (
                    SELECT MIN(p.id) FROM projects p WHERE p.programme_id = a.programme_id
                )
          )
        """
    )

    # 3. Ensure project_categories contains every category used in question_bank, then backfill category_id
    op.execute(
        """
        INSERT INTO project_categories (project_id, category_name, created_at)
        SELECT DISTINCT
            q.project_id,
            LOWER(REPLACE(REPLACE(BTRIM(q.question_category), ' ', '_'), '-', '_')),
            NOW()
        FROM question_bank q
        WHERE q.project_id IS NOT NULL
          AND q.question_category IS NOT NULL
          AND BTRIM(q.question_category) <> ''
        ON CONFLICT (project_id, category_name) DO NOTHING
        """
    )
    op.execute(
        """
        UPDATE question_bank q
        SET category_id = pc.id
        FROM project_categories pc
        WHERE q.project_id = pc.project_id
          AND q.question_category IS NOT NULL
          AND BTRIM(q.question_category) <> ''
          AND LOWER(REPLACE(REPLACE(BTRIM(q.question_category), ' ', '_'), '-', '_')) = LOWER(pc.category_name)
        """
    )

    # 4. Normalize candidate_email and safely deduplicate duplicate candidate emails (keep earliest/registered cid)
    op.execute(
        """
        WITH ranked AS (
            SELECT
                cid,
                LOWER(BTRIM(candidate_email)) AS norm_email,
                FIRST_VALUE(cid) OVER (
                    PARTITION BY LOWER(BTRIM(candidate_email))
                    ORDER BY
                        CASE WHEN registration_status = 'REGISTERED' OR first_name IS NOT NULL THEN 0 ELSE 1 END,
                        cid ASC
                ) AS canonical_cid
            FROM candidate
        ),
        dups AS (
            SELECT cid AS dup_cid, canonical_cid
            FROM ranked
            WHERE cid <> canonical_cid
        )
        UPDATE test_assigned_to_candidate t
        SET candidate_id = d.canonical_cid
        FROM dups d
        WHERE t.candidate_id = d.dup_cid
        """
    )
    op.execute(
        """
        WITH ranked AS (
            SELECT
                cid,
                FIRST_VALUE(cid) OVER (
                    PARTITION BY LOWER(BTRIM(candidate_email))
                    ORDER BY
                        CASE WHEN registration_status = 'REGISTERED' OR first_name IS NOT NULL THEN 0 ELSE 1 END,
                        cid ASC
                ) AS canonical_cid
            FROM candidate
        ),
        dups AS (
            SELECT cid AS dup_cid, canonical_cid
            FROM ranked
            WHERE cid <> canonical_cid
        )
        UPDATE invitation_audit_log l
        SET candidate_id = d.canonical_cid
        FROM dups d
        WHERE l.candidate_id = d.dup_cid
        """
    )
    op.execute(
        """
        WITH ranked AS (
            SELECT
                cid,
                FIRST_VALUE(cid) OVER (
                    PARTITION BY LOWER(BTRIM(candidate_email))
                    ORDER BY
                        CASE WHEN registration_status = 'REGISTERED' OR first_name IS NOT NULL THEN 0 ELSE 1 END,
                        cid ASC
                ) AS canonical_cid
            FROM candidate
        ),
        dups AS (
            SELECT cid AS dup_cid, canonical_cid
            FROM ranked
            WHERE cid <> canonical_cid
        )
        UPDATE candidate_test_assignment a
        SET candidate_id = d.canonical_cid
        FROM dups d
        WHERE a.candidate_id = d.dup_cid
          AND NOT EXISTS (
              SELECT 1
              FROM candidate_test_assignment existing
              WHERE existing.candidate_id = d.canonical_cid
                AND existing.programme_id = a.programme_id
                AND existing.project_id IS NOT DISTINCT FROM a.project_id
          )
        """
    )
    op.execute(
        """
        WITH ranked AS (
            SELECT
                cid,
                FIRST_VALUE(cid) OVER (
                    PARTITION BY LOWER(BTRIM(candidate_email))
                    ORDER BY
                        CASE WHEN registration_status = 'REGISTERED' OR first_name IS NOT NULL THEN 0 ELSE 1 END,
                        cid ASC
                ) AS canonical_cid
            FROM candidate
        )
        DELETE FROM candidate c
        USING ranked r
        WHERE c.cid = r.cid AND r.cid <> r.canonical_cid
        """
    )
    op.execute("UPDATE candidate SET candidate_email = LOWER(BTRIM(candidate_email))")
    op.execute("UPDATE employee SET email = LOWER(BTRIM(email)), username = LOWER(BTRIM(username))")

    # 5. Backfill candidate.dob_date from VARCHAR dob
    op.execute(
        """
        UPDATE candidate
        SET dob_date = CASE
            WHEN dob IS NULL OR BTRIM(dob) = '' THEN NULL
            WHEN BTRIM(dob) ~ '^\\d{4}-\\d{2}-\\d{2}$' THEN TO_DATE(BTRIM(dob), 'YYYY-MM-DD')
            WHEN BTRIM(dob) ~ '^\\d{2}/\\d{2}/\\d{4}$' THEN TO_DATE(BTRIM(dob), 'DD/MM/YYYY')
            WHEN BTRIM(dob) ~ '^\\d{2}-\\d{2}-\\d{4}$' THEN TO_DATE(BTRIM(dob), 'DD-MM-YYYY')
            ELSE NULL
        END
        """
    )

    # 6. Backfill missing candidate_test_assignment rows from legacy candidate rows
    op.execute(
        """
        INSERT INTO candidate_test_assignment (
            candidate_id,
            programme_id,
            project_id,
            employee_id,
            test_token,
            invitation_type,
            status,
            test_mail_sent_status,
            test_link_sent_at,
            test_completion_at,
            created_at
        )
        SELECT
            c.cid,
            c.programme_id,
            c.project_id,
            c.employee_id,
            COALESCE(NULLIF(BTRIM(c.test_token), ''), gen_random_uuid()::text),
            'REGISTRATION_AND_TEST',
            CASE WHEN c.test_completion_at IS NOT NULL THEN 'COMPLETED' ELSE 'INVITED' END,
            COALESCE(c.test_mail_sent_status, FALSE),
            c.test_link_sent_at,
            c.test_completion_at,
            c.created_at
        FROM candidate c
        WHERE c.project_id IS NOT NULL
          AND NOT EXISTS (
              SELECT 1
              FROM candidate_test_assignment a
              WHERE a.candidate_id = c.cid
                AND a.project_id = c.project_id
          )
        ON CONFLICT DO NOTHING
        """
    )

    # 7. Backfill test_assigned_to_candidate.assignment_id
    op.execute(
        """
        UPDATE test_assigned_to_candidate t
        SET assignment_id = a.id
        FROM candidate_test_assignment a
        WHERE t.assignment_id IS NULL
          AND a.test_id = t.test_id
        """
    )
    op.execute(
        """
        UPDATE test_assigned_to_candidate t
        SET assignment_id = a.id
        FROM candidate_test_assignment a
        WHERE t.assignment_id IS NULL
          AND a.candidate_id = t.candidate_id
          AND a.project_id IS NOT DISTINCT FROM t.project_id
        """
    )

    # 8. Backfill invitation_audit_log.assignment_id
    op.execute(
        """
        UPDATE invitation_audit_log l
        SET assignment_id = a.id
        FROM candidate_test_assignment a
        WHERE l.assignment_id IS NULL
          AND l.candidate_id = a.candidate_id
          AND l.project_id IS NOT DISTINCT FROM a.project_id
        """
    )


def downgrade() -> None:
    op.drop_column("invitation_audit_log", "assignment_id")
    op.drop_column("question_bank", "category_id")
    op.drop_column("candidate", "dob_date")
    op.drop_column("candidate", "registration_token_expires_at")
    op.drop_column("employee", "deactivated_at")
