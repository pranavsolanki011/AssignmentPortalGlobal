"""add pass_mark column to projects

Revision ID: c1d2e3f4a5b6
Revises: ab12cd34ef56
Create Date: 2026-10-16 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c1d2e3f4a5b6'
down_revision: Union[str, Sequence[str], None] = 'ab12cd34ef56'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    columns = [c['name'] for c in inspector.get_columns('projects')]

    if 'pass_mark' not in columns:
        op.add_column(
            'projects',
            sa.Column('pass_mark', sa.Integer(), server_default='60', nullable=False),
        )


def downgrade() -> None:
    """Downgrade schema."""
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    columns = [c['name'] for c in inspector.get_columns('projects')]

    if 'pass_mark' in columns:
        op.drop_column('projects', 'pass_mark')
