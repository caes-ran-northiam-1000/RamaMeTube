"""Add a default ordering mode to playlists.

Revision ID: 0003_collection_sort_mode
Revises: 0002_search_history
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy import inspect

revision = "0003_collection_sort_mode"
down_revision = "0002_search_history"
branch_labels = None
depends_on = None


def upgrade() -> None:
    columns = {column["name"] for column in inspect(op.get_bind()).get_columns("collections")}
    if "sort_mode" not in columns:
        op.add_column(
            "collections",
            sa.Column("sort_mode", sa.Text(), server_default="manual", nullable=False),
        )
    if "updated_at" not in columns:
        op.add_column(
            "collections",
            sa.Column(
                "updated_at",
                sa.DateTime(timezone=True),
                server_default=sa.text("now()"),
                nullable=False,
            ),
        )


def downgrade() -> None:
    columns = {column["name"] for column in inspect(op.get_bind()).get_columns("collections")}
    if "updated_at" in columns:
        op.drop_column("collections", "updated_at")
    if "sort_mode" in columns:
        op.drop_column("collections", "sort_mode")
