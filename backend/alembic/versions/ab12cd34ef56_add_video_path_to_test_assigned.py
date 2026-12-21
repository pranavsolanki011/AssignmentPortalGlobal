"""add_video_path_to_test_assigned_to_candidate

Revision ID: ab12cd34ef56
Revises: b4c5d6e7f8a9
Create Date: 2026-09-25 11:30:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'ab12cd34ef56'
down_revision: Union[str, Sequence[str], None] = 'b4c5d6e7f8a9'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    columns = [c['name'] for c in inspector.get_columns('test_assigned_to_candidate')]

    if 'video_path' not in columns:
        op.add_column(
            'test_assigned_to_candidate',
            sa.Column('video_path', sa.String(length=500), nullable=True),
        )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('test_assigned_to_candidate', 'video_path')