"""Refactor candidate registration - remove credentials, add token tracking

Revision ID: a1b2c3d4e5f6
Revises: 8f8c974ec5ff
Create Date: 2026-05-29 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a1b2c3d4e5f6'
down_revision: Union[str, Sequence[str], None] = '8f8c974ec5ff'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema - refactor candidate registration."""

    # Drop the unique constraint on username
    op.drop_index(op.f('ix_candidate_username'), table_name='candidate')

    # Remove username and password columns
    op.drop_column('candidate', 'username')
    op.drop_column('candidate', 'password')

    # Make first_name, last_name, contact_number nullable
    op.alter_column('candidate', 'first_name', existing_type=sa.String(), nullable=True)
    op.alter_column('candidate', 'last_name', existing_type=sa.String(), nullable=True)
    op.alter_column('candidate', 'contact_number', existing_type=sa.String(), nullable=True)

    # Since contact_number is now nullable, we need to drop the unique constraint
    # to allow multiple candidates with NULL contact_number
    op.drop_index(op.f('ix_candidate_contact_number'), table_name='candidate')
    op.create_index(op.f('ix_candidate_contact_number'), 'candidate', ['contact_number'], unique=False)

    # Add registration_token_sent_at column for tracking when registration link was sent
    op.add_column('candidate', sa.Column('registration_token_sent_at', sa.TIMESTAMP(), nullable=True))


def downgrade() -> None:
    """Downgrade schema - restore candidate registration."""

    # Remove registration_token_sent_at column
    op.drop_column('candidate', 'registration_token_sent_at')

    # Restore contact_number to unique constraint
    op.drop_index(op.f('ix_candidate_contact_number'), table_name='candidate')
    op.create_index(op.f('ix_candidate_contact_number'), 'candidate', ['contact_number'], unique=True)

    # Make first_name, last_name, contact_number not nullable again
    op.alter_column('candidate', 'contact_number', existing_type=sa.String(), nullable=False)
    op.alter_column('candidate', 'last_name', existing_type=sa.String(), nullable=False)
    op.alter_column('candidate', 'first_name', existing_type=sa.String(), nullable=False)

    # Re-add username and password columns
    op.add_column('candidate', sa.Column('password', sa.String(), nullable=False))
    op.add_column('candidate', sa.Column('username', sa.String(), nullable=False))

    # Restore username index
    op.create_index(op.f('ix_candidate_username'), 'candidate', ['username'], unique=True)
