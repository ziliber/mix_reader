"""novel → text 统一改名：媒体类型与副本 kind 的数据迁移

将存量 file.media_type='novel' 更新为 'text'，
将存量 copy.kind 的 novel_excerpt/novel_format 更新为 text_excerpt/text_format。

Revision ID: 7c9a2f6d1b04
Revises: f4a1c0de9a11
Create Date: 2026-12-02 14:20:00.000000

"""
from collections.abc import Sequence

from alembic import op


revision: str = '7c9a2f6d1b04'
down_revision: str | None = 'f4a1c0de9a11'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # file.media_type: novel → text
    op.execute("UPDATE file SET media_type = 'text' WHERE media_type = 'novel'")
    # copy.kind: novel_excerpt → text_excerpt, novel_format → text_format
    op.execute("UPDATE copy SET kind = 'text_excerpt' WHERE kind = 'novel_excerpt'")
    op.execute("UPDATE copy SET kind = 'text_format' WHERE kind = 'novel_format'")


def downgrade() -> None:
    op.execute("UPDATE copy SET kind = 'novel_format' WHERE kind = 'text_format'")
    op.execute("UPDATE copy SET kind = 'novel_excerpt' WHERE kind = 'text_excerpt'")
    op.execute("UPDATE file SET media_type = 'novel' WHERE media_type = 'text'")