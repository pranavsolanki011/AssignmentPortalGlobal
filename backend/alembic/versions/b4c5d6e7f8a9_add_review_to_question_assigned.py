"""add review column to question_assigned_to_candidate

Revision ID: b4c5d6e7f8a9
Revises: a3b4c5d6e7f8
Create Date: 2026-08-18 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b4c5d6e7f8a9'
down_revision: Union[str, Sequence[str], None] = 'a3b4c5d6e7f8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    columns = [c['name'] for c in inspector.get_columns('question_assigned_to_candidate')]

    if 'review' not in columns:
        op.add_column('question_assigned_to_candidate', sa.Column('review', sa.Boolean(), server_default='false', nullable=False))

    op.execute(
        "UPDATE question_assigned_to_candidate SET review = TRUE "
        "WHERE question_id IN (SELECT id FROM question_bank WHERE question_type = 'objective')"
    )


def downgrade() -> None:
    """Downgrade schema."""
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    columns = [c['name'] for c in inspector.get_columns('question_assigned_to_candidate')]

    if 'review' in columns:
        op.drop_column('question_assigned_to_candidate', 'review')
