"""rename HAT tables and columns

Revision ID: f1a2b3c4d5e6
Revises: dee45ed5c649
Create Date: 2026-07-30 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'f1a2b3c4d5e6'
down_revision: Union[str, Sequence[str], None] = 'dee45ed5c649'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.rename_table('assessment_test', 'test_assigned_to_candidate')
    op.rename_table('assessment_questions', 'question_assigned_to_candidate')
    op.alter_column('test_assigned_to_candidate', 'id', new_column_name='test_id')


def downgrade() -> None:
    op.alter_column('test_assigned_to_candidate', 'test_id', new_column_name='id')
    op.rename_table('question_assigned_to_candidate', 'assessment_questions')
    op.rename_table('test_assigned_to_candidate', 'assessment_test')
