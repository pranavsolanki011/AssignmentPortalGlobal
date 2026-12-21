"""drop created_at from test_assigned_to_candidate and test_violation

Revision ID: d7e8f9a0b1c2
Revises: f2a3b4c5d6e7
Create Date: 2026-08-03 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd7e8f9a0b1c2'
down_revision: Union[str, Sequence[str], None] = 'f2a3b4c5d6e7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.drop_column('test_assigned_to_candidate', 'created_at')
    op.drop_column('test_violation', 'created_at')


def downgrade() -> None:
    """Downgrade schema."""
    op.add_column('test_assigned_to_candidate', sa.Column('created_at', sa.TIMESTAMP(), nullable=False, server_default=sa.text('NOW()')))
    op.add_column('test_violation', sa.Column('created_at', sa.TIMESTAMP(), nullable=False, server_default=sa.text('NOW()')))
