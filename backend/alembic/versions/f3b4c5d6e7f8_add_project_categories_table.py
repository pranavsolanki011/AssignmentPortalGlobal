"""add project_categories table and seed defaults

Revision ID: f3b4c5d6e7f8
Revises: e2f3a4b5c6d7
Create Date: 2026-10-29 11:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f3b4c5d6e7f8'
down_revision: Union[str, Sequence[str], None] = 'e2f3a4b5c6d7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    tables = inspector.get_table_names()

    if 'project_categories' not in tables:
        op.create_table(
            'project_categories',
            sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True, nullable=False),
            sa.Column('project_id', sa.Integer(), sa.ForeignKey('projects.id', ondelete='CASCADE'), nullable=False),
            sa.Column('category_name', sa.String(), nullable=False),
            sa.Column('created_at', sa.TIMESTAMP(), server_default=sa.func.now(), nullable=False),
            sa.UniqueConstraint('project_id', 'category_name', name='uq_project_categories_project_id_category_name')
        )
        op.create_index(
            'ix_project_categories_project_id',
            'project_categories',
            ['project_id'],
            unique=False
        )

        # Seed standard categories for existing projects
        default_categories = [
            "security_question",
            "analytics_and_programming_logic",
            "sql_and_datadesign",
            "programming_and_algorithm",
            "system_design_and_analytical"
        ]

        # Retrieve existing project IDs
        project_rows = conn.execute(sa.text("SELECT id FROM projects")).fetchall()
        for row in project_rows:
            proj_id = row[0]
            # Also fetch any distinct question categories currently in question_bank for this project
            existing_cats_rows = conn.execute(
                sa.text("SELECT DISTINCT question_category FROM question_bank WHERE project_id = :pid AND question_category IS NOT NULL AND question_category != ''"),
                {"pid": proj_id}
            ).fetchall()
            existing_cats = {r[0] for r in existing_cats_rows if r[0]}

            combined_cats = set(default_categories).union(existing_cats)
            for cat in combined_cats:
                conn.execute(
                    sa.text(
                        "INSERT INTO project_categories (project_id, category_name) VALUES (:pid, :cname) "
                        "ON CONFLICT ON CONSTRAINT uq_project_categories_project_id_category_name DO NOTHING"
                    ),
                    {"pid": proj_id, "cname": cat}
                )


def downgrade() -> None:
    """Downgrade schema."""
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    tables = inspector.get_table_names()

    if 'project_categories' in tables:
        op.drop_table('project_categories')

