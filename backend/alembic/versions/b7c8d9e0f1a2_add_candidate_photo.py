"""Add candidate photo

Revision ID: b7c8d9e0f1a2
Revises: a1b2c3d4e5f6
Create Date: 2026-05-29 09:45:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b7c8d9e0f1a2'
down_revision: Union[str, Sequence[str], None] = 'a1b2c3d4e5f6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add captured candidate photo storage."""
    op.add_column('candidate', sa.Column('candidate_photo', sa.Text(), nullable=True))


def downgrade() -> None:
    """Remove captured candidate photo storage."""
    op.drop_column('candidate', 'candidate_photo')
