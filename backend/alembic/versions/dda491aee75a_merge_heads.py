"""merge heads

Revision ID: dda491aee75a
Revises: 9191aedfb3e1, 9e64a84e239e
Create Date: 2026-07-29 09:36:12.559342

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'dda491aee75a'
down_revision: Union[str, Sequence[str], None] = ('9191aedfb3e1', '9e64a84e239e')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    pass


def downgrade() -> None:
    """Downgrade schema."""
    pass
