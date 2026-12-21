"""add question_category column to question_bank

Revision ID: f2a3b4c5d6e7
Revises: e6418b474e97
Create Date: 2026-08-03 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f2a3b4c5d6e7'
down_revision: Union[str, Sequence[str], None] = 'e6418b474e97'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    columns = [c['name'] for c in inspector.get_columns('question_bank')]

    if 'question_category' not in columns:
        op.add_column('question_bank', sa.Column('question_category', sa.String(), nullable=True))

        # Preserve the category currently stored inside `question`
        op.execute("UPDATE question_bank SET question_category = question")
        # Move the actual question text currently stored inside `question_url` to `question`
        op.execute("UPDATE question_bank SET question = question_url")
        # `question_url` now only holds an image reference URL
        op.execute("UPDATE question_bank SET question_url = ''")


def downgrade() -> None:
    """Downgrade schema."""
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    columns = [c['name'] for c in inspector.get_columns('question_bank')]

    if 'question_category' in columns:
        op.execute("UPDATE question_bank SET question_url = question")
        op.execute("UPDATE question_bank SET question = question_category")
        op.drop_column('question_bank', 'question_category')
