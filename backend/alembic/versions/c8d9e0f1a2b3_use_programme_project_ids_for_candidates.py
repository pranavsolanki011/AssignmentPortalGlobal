"""Use programme and project ids for candidates

Revision ID: c8d9e0f1a2b3
Revises: 7557e78b3eae
Create Date: 2026-06-01 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'c8d9e0f1a2b3'
down_revision: Union[str, Sequence[str], None] = '7557e78b3eae'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Move candidate programme/project from enums to shared FK ids."""
    op.add_column('candidate', sa.Column('programme_id', sa.Integer(), nullable=True))
    op.add_column('candidate', sa.Column('project_id', sa.Integer(), nullable=True))

    op.execute(
        """
        UPDATE candidate
        SET programme_id = programmes.id
        FROM programmes
        WHERE lower(candidate.programme::text) = programmes.name
        """
    )
    op.execute(
        """
        UPDATE candidate
        SET project_id = projects.id
        FROM projects
        WHERE lower(candidate.project::text) = projects.name
        """
    )

    op.alter_column('candidate', 'programme_id', existing_type=sa.Integer(), nullable=False)
    op.alter_column('candidate', 'project_id', existing_type=sa.Integer(), nullable=False)

    op.create_foreign_key(
        'fk_candidate_programme_id_programmes',
        'candidate',
        'programmes',
        ['programme_id'],
        ['id'],
    )
    op.create_foreign_key(
        'fk_candidate_project_id_projects',
        'candidate',
        'projects',
        ['project_id'],
        ['id'],
    )

    op.drop_column('candidate', 'programme')
    op.drop_column('candidate', 'project')


def downgrade() -> None:
    """Restore candidate programme/project enum columns."""
    programme_enum = postgresql.ENUM('PSE', 'HIGHSPRING', name='qaprogrammeenum', create_type=False)
    project_enum = postgresql.ENUM('HITL', 'HITL_1', 'HITL_2', 'SEMI_TECH', name='qaprojectenum', create_type=False)

    op.add_column('candidate', sa.Column('programme', programme_enum, nullable=True))
    op.add_column('candidate', sa.Column('project', project_enum, nullable=True))

    op.execute(
        """
        UPDATE candidate
        SET programme = upper(programmes.name)::qaprogrammeenum
        FROM programmes
        WHERE candidate.programme_id = programmes.id
        """
    )
    op.execute(
        """
        UPDATE candidate
        SET project = upper(projects.name)::qaprojectenum
        FROM projects
        WHERE candidate.project_id = projects.id
        """
    )

    op.alter_column('candidate', 'programme', existing_type=programme_enum, nullable=False)
    op.alter_column('candidate', 'project', existing_type=project_enum, nullable=False)

    op.drop_constraint('fk_candidate_project_id_projects', 'candidate', type_='foreignkey')
    op.drop_constraint('fk_candidate_programme_id_programmes', 'candidate', type_='foreignkey')
    op.drop_column('candidate', 'project_id')
    op.drop_column('candidate', 'programme_id')
