import uuid

from sqlalchemy import JSON, Boolean, Index, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


class Copy(TimestampMixin, Base):
    """副本：对文件/副本的所有修改以"参数 + 元数据"形式保存，不写回原文件。
    source_type='file' 基于原件；'copy' 基于另一副本（支持链式再建），渲染时
    沿链合并参数（子副本覆盖父副本）。"""

    __tablename__ = "copy"
    __table_args__ = (Index("ix_copy_root_file", "root_file_id"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    source_type: Mapped[str] = mapped_column(String(10), index=True)  # file / copy
    source_id: Mapped[uuid.UUID] = mapped_column(Uuid, index=True)
    # 冗余根文件 id：用于「打开某文件即列出其全部后代副本」，避免递归 CTE。
    # 源为 file 时 = source_id；源为 copy 时继承父副本的 root_file_id。
    root_file_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True)
    kind: Mapped[str] = mapped_column(String(30), index=True)
    title: Mapped[str] = mapped_column(String(300))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    params: Mapped[dict] = mapped_column(JSON, default=dict)
    artifact_path: Mapped[str | None] = mapped_column(String(2000), nullable=True)
    favorite: Mapped[bool] = mapped_column(Boolean, default=False)
    orphaned: Mapped[bool] = mapped_column(Boolean, default=False)
