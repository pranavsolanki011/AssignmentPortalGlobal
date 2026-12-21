"""Multi-project candidate registry and direct test access

Revision ID: c1a2b3c4d5e6
Revises: ab12cd34ef56
Create Date: 2026-10-26 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c1a2b3c4d5e6'
down_revision: Union[str, Sequence[str], None] = 'c1d2e3f4a5b6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    # 1. Add registration_status to candidate table
    candidate_columns = [c['name'] for c in inspector.get_columns('candidate')]
    if 'registration_status' not in candidate_columns:
        op.add_column(
            'candidate',
            sa.Column('registration_status', sa.String(length=30), nullable=False, server_default='PENDING'),
        )
        # Update existing registered candidates
        conn.execute(
            sa.text("UPDATE candidate SET registration_status = 'REGISTERED' WHERE first_name IS NOT NULL AND first_name != ''")
        )

    # Ensure index on candidate_email
    indexes = [idx['name'] for idx in inspector.get_indexes('candidate')]
    if 'ix_candidate_candidate_email' not in indexes:
        op.create_index('ix_candidate_candidate_email', 'candidate', ['candidate_email'], unique=False)

    tables = inspector.get_table_names()

    # 2. Create candidate_test_assignment table
    if 'candidate_test_assignment' not in tables:
        op.create_table(
            'candidate_test_assignment',
            sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
            sa.Column('candidate_id', sa.Integer(), nullable=False),
            sa.Column('programme_id', sa.Integer(), nullable=False),
            sa.Column('project_id', sa.Integer(), nullable=True),
            sa.Column('employee_id', sa.Integer(), nullable=False),
            sa.Column('test_id', sa.Integer(), nullable=True),
            sa.Column('test_token', sa.String(), nullable=False),
            sa.Column('invitation_type', sa.String(length=50), nullable=False, server_default='REGISTRATION_AND_TEST'),
            sa.Column('status', sa.String(length=30), nullable=False, server_default='INVITED'),
            sa.Column('test_mail_sent_status', sa.Boolean(), nullable=False, server_default=sa.text('false')),
            sa.Column('test_link_sent_at', sa.TIMESTAMP(), nullable=True),
            sa.Column('test_completion_at', sa.TIMESTAMP(), nullable=True),
            sa.Column('created_at', sa.TIMESTAMP(), server_default=sa.text('now()'), nullable=False),
            sa.ForeignKeyConstraint(['candidate_id'], ['candidate.cid'], ondelete='CASCADE'),
            sa.ForeignKeyConstraint(['programme_id'], ['programmes.id']),
            sa.ForeignKeyConstraint(['project_id'], ['projects.id']),
            sa.ForeignKeyConstraint(['employee_id'], ['employee.id']),
            sa.ForeignKeyConstraint(['test_id'], ['test_assigned_to_candidate.test_id'], ondelete='SET NULL'),
            sa.PrimaryKeyConstraint('id'),
            sa.UniqueConstraint('candidate_id', 'programme_id', 'project_id', name='uq_candidate_programme_project_assignment'),
        )
        op.create_index('ix_candidate_test_assignment_id', 'candidate_test_assignment', ['id'], unique=False)
        op.create_index('ix_candidate_test_assignment_candidate_id', 'candidate_test_assignment', ['candidate_id'], unique=False)
        op.create_index('ix_candidate_test_assignment_test_token', 'candidate_test_assignment', ['test_token'], unique=True)

    # 3. Create invitation_audit_log table
    if 'invitation_audit_log' not in tables:
        op.create_table(
            'invitation_audit_log',
            sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
            sa.Column('candidate_id', sa.Integer(), nullable=False),
            sa.Column('employee_id', sa.Integer(), nullable=False),
            sa.Column('programme_id', sa.Integer(), nullable=False),
            sa.Column('project_id', sa.Integer(), nullable=True),
            sa.Column('candidate_email', sa.String(), nullable=False),
            sa.Column('invitation_type', sa.String(length=50), nullable=False),
            sa.Column('status', sa.String(length=50), nullable=False, server_default='SENT'),
            sa.Column('details', sa.Text(), nullable=True),
            sa.Column('created_at', sa.TIMESTAMP(), server_default=sa.text('now()'), nullable=False),
            sa.ForeignKeyConstraint(['candidate_id'], ['candidate.cid'], ondelete='CASCADE'),
            sa.ForeignKeyConstraint(['employee_id'], ['employee.id']),
            sa.ForeignKeyConstraint(['programme_id'], ['programmes.id']),
            sa.ForeignKeyConstraint(['project_id'], ['projects.id']),
            sa.PrimaryKeyConstraint('id'),
        )
        op.create_index('ix_invitation_audit_log_id', 'invitation_audit_log', ['id'], unique=False)
        op.create_index('ix_invitation_audit_log_candidate_id', 'invitation_audit_log', ['candidate_id'], unique=False)
        op.create_index('ix_invitation_audit_log_candidate_email', 'invitation_audit_log', ['candidate_email'], unique=False)

    # 4. Add columns to test_assigned_to_candidate
    test_columns = [c['name'] for c in inspector.get_columns('test_assigned_to_candidate')]
    if 'assignment_id' not in test_columns:
        op.add_column(
            'test_assigned_to_candidate',
            sa.Column('assignment_id', sa.Integer(), nullable=True),
        )
        op.create_foreign_key(
            'fk_test_assignment_id',
            'test_assigned_to_candidate',
            'candidate_test_assignment',
            ['assignment_id'],
            ['id'],
            ondelete='SET NULL',
        )

    if 'project_id' not in test_columns:
        op.add_column(
            'test_assigned_to_candidate',
            sa.Column('project_id', sa.Integer(), nullable=True),
        )
        op.create_foreign_key(
            'fk_test_project_id',
            'test_assigned_to_candidate',
            'projects',
            ['project_id'],
            ['id'],
        )

    if 'programme_id' not in test_columns:
        op.add_column(
            'test_assigned_to_candidate',
            sa.Column('programme_id', sa.Integer(), nullable=True),
        )
        op.create_foreign_key(
            'fk_test_programme_id',
            'test_assigned_to_candidate',
            'programmes',
            ['programme_id'],
            ['id'],
        )

    # 5. Backfill existing candidate rows into candidate_test_assignment
    conn.execute(sa.text("""
        INSERT INTO candidate_test_assignment (
            candidate_id, programme_id, project_id, employee_id, test_id,
            test_token, invitation_type, status, test_mail_sent_status,
            test_link_sent_at, test_completion_at, created_at
        )
        SELECT
            c.cid,
            c.programme_id,
            c.project_id,
            c.employee_id,
            t.test_id,
            COALESCE(c.test_token, md5(random()::text || c.cid::text)),
            'REGISTRATION_AND_TEST',
            CASE
                WHEN t.status = 'COMPLETED' THEN 'COMPLETED'
                WHEN t.status = 'IN_PROGRESS' THEN 'IN_PROGRESS'
                ELSE 'INVITED'
            END,
            COALESCE(c.test_mail_sent_status, false),
            c.test_link_sent_at,
            c.test_completion_at,
            c.created_at
        FROM candidate c
        LEFT JOIN test_assigned_to_candidate t ON t.candidate_id = c.cid
        ON CONFLICT (candidate_id, programme_id, project_id) DO NOTHING
    """))

    # Backfill assignment_id, project_id, programme_id into test_assigned_to_candidate
    conn.execute(sa.text("""
        UPDATE test_assigned_to_candidate t
        SET
            assignment_id = a.id,
            project_id = a.project_id,
            programme_id = a.programme_id
        FROM candidate_test_assignment a
        WHERE a.candidate_id = t.candidate_id AND a.test_id = t.test_id
    """))


def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    test_columns = [c['name'] for c in inspector.get_columns('test_assigned_to_candidate')]
    if 'assignment_id' in test_columns:
        op.drop_constraint('fk_test_assignment_id', 'test_assigned_to_candidate', type_='foreignkey')
        op.drop_column('test_assigned_to_candidate', 'assignment_id')
    if 'project_id' in test_columns:
        op.drop_constraint('fk_test_project_id', 'test_assigned_to_candidate', type_='foreignkey')
        op.drop_column('test_assigned_to_candidate', 'project_id')
    if 'programme_id' in test_columns:
        op.drop_constraint('fk_test_programme_id', 'test_assigned_to_candidate', type_='foreignkey')
        op.drop_column('test_assigned_to_candidate', 'programme_id')

    tables = inspector.get_table_names()
    if 'invitation_audit_log' in tables:
        op.drop_table('invitation_audit_log')
    if 'candidate_test_assignment' in tables:
        op.drop_table('candidate_test_assignment')

    candidate_columns = [c['name'] for c in inspector.get_columns('candidate')]
    if 'registration_status' in candidate_columns:
        op.drop_column('candidate', 'registration_status')

