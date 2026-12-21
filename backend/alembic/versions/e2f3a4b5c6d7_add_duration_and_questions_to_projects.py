"""add test_duration_minutes and total_questions to projects

Revision ID: e2f3a4b5c6d7
Revises: c1a2b3c4d5e6
Create Date: 2026-10-28 14:35:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e2f3a4b5c6d7'
down_revision: Union[str, Sequence[str], None] = 'c1a2b3c4d5e6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    columns = [c['name'] for c in inspector.get_columns('projects')]

    if 'test_duration_minutes' not in columns:
        op.add_column(
            'projects',
            sa.Column('test_duration_minutes', sa.Integer(), server_default='15', nullable=False),
        )

    if 'total_questions' not in columns:
        op.add_column(
            'projects',
            sa.Column('total_questions', sa.Integer(), server_default='10', nullable=False),
        )


def downgrade() -> None:
    """Downgrade schema."""
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    columns = [c['name'] for c in inspector.get_columns('projects')]

    if 'test_duration_minutes' in columns:
        op.drop_column('projects', 'test_duration_minutes')

    if 'total_questions' in columns:
        op.drop_column('projects', 'total_questions')

