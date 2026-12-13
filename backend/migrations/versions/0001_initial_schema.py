"""Initial RamaMeTube schema.

Revision ID: 0001_initial_schema
Revises:
"""
from alembic import op

from app.db.base import Base
from app.models import (  # noqa: F401
    artefact,
    audit_log,
    collection,
    device,
    export_job,
    share_link,
    tag,
    transcript,
    upload_session,
    user,
    video,
    watch_state,
)

revision = "0001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    op.execute("CREATE EXTENSION IF NOT EXISTS citext")
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")
    op.execute("CREATE EXTENSION IF NOT EXISTS pgcrypto")
    Base.metadata.create_all(bind=bind)


def downgrade() -> None:
    bind = op.get_bind()
    Base.metadata.drop_all(bind=bind)
