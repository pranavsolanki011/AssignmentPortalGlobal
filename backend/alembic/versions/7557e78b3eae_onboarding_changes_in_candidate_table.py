"""No-op onboarding branch marker

Revision ID: 7557e78b3eae
Revises: b7c8d9e0f1a2
Create Date: 2026-06-01 04:11:05.056098

"""
from typing import Sequence, Union


# revision identifiers, used by Alembic.
revision: str = '7557e78b3eae'
down_revision: Union[str, Sequence[str], None] = 'b7c8d9e0f1a2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Already covered by previous onboarding migrations."""
    pass


def downgrade() -> None:
    """No schema changes to reverse."""
    pass
