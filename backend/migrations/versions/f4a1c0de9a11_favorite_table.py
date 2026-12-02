"""favorite 独立收藏表 + 迁移现有 bool 收藏

Revision ID: f4a1c0de9a11
Revises: 059a1e73537e
Create Date: 2026-12-02 11:30:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = 'f4a1c0de9a11'
down_revision: str | None = '059a1e73537e'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        'favorite',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('target_type', sa.String(length=10), nullable=False),
        sa.Column('target_id', sa.Uuid(), nullable=False),
        sa.Column('note', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('target_type', 'target_id', name='uq_favorite_target'),
    )
    op.create_index('ix_favorite_target_id', 'favorite', ['target_id'], unique=False)

    # 迁移现有 bool 收藏到新表（file）
    op.execute(
        """
        INSERT INTO favorite (id, target_type, target_id, note, created_at, updated_at)
        SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' ||
                      substr(hex(randomblob(2)),2) || '-a' ||
                      substr(hex(randomblob(2)),2) || '-' || hex(randomblob(6))),
               'file', id, NULL, datetime('now'), datetime('now')
        FROM file WHERE favorite = 1
        """
    )
    # 迁移现有 bool 收藏到新表（copy）
    op.execute(
        """
        INSERT INTO favorite (id, target_type, target_id, note, created_at, updated_at)
        SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' ||
                      substr(hex(randomblob(2)),2) || '-a' ||
                      substr(hex(randomblob(2)),2) || '-' || hex(randomblob(6))),
               'copy', id, NULL, datetime('now'), datetime('now')
        FROM copy WHERE favorite = 1
        """
    )

    # 保留 File.favorite / Copy.favorite 作为镜像快照，不删除列


def downgrade() -> None:
    op.drop_index('ix_favorite_target_id', table_name='favorite')
    op.drop_table('favorite')