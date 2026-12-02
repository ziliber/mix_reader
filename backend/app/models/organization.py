import uuid
from datetime import datetime

from sqlalchemy import (
    JSON,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, utcnow


class Tag(Base):
    __tablename__ = "tag"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(100), unique=True, index=True)
    color: Mapped[str | None] = mapped_column(String(20), nullable=True)


class Tagging(Base):
    """多态打标：target_type ∈ {file, copy}。"""

    __tablename__ = "tagging"
    __table_args__ = (
        UniqueConstraint("tag_id", "target_type", "target_id", name="uq_tagging"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    tag_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("tag.id", ondelete="CASCADE"), index=True
    )
    target_type: Mapped[str] = mapped_column(String(10))
    target_id: Mapped[uuid.UUID] = mapped_column(Uuid)


class Collection(TimestampMixin, Base):
    __tablename__ = "collection"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)


class CollectionItem(Base):
    __tablename__ = "collection_item"
    __table_args__ = (
        UniqueConstraint(
            "collection_id", "target_type", "target_id", name="uq_collection_item"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    collection_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("collection.id", ondelete="CASCADE"), index=True
    )
    target_type: Mapped[str] = mapped_column(String(10))
    target_id: Mapped[uuid.UUID] = mapped_column(Uuid)
    position: Mapped[int] = mapped_column(Integer, default=0)


class History(Base):
    """阅读历史：position 存 JSON（如滚动 offset / 视频秒数 / 图片缩放）。"""

    __tablename__ = "history"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    target_type: Mapped[str] = mapped_column(String(10))
    target_id: Mapped[uuid.UUID] = mapped_column(Uuid, index=True)
    position: Mapped[dict] = mapped_column(JSON, default=dict)
    visited_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Favorite(TimestampMixin, Base):
    """收藏：独立记录目标 + 描述(note)。
    作为 file/copy 收藏的权威数据源；File.favorite/Copy.favorite 布尔为其镜像快照。"""

    __tablename__ = "favorite"
    __table_args__ = (
        UniqueConstraint("target_type", "target_id", name="uq_favorite_target"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    target_type: Mapped[str] = mapped_column(String(10))
    target_id: Mapped[uuid.UUID] = mapped_column(Uuid, index=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)


class Setting(Base):
    """全局设置：key-value，value 为 JSON 文本。"""

    __tablename__ = "setting"

    key: Mapped[str] = mapped_column(String(100), primary_key=True)
    value: Mapped[str] = mapped_column(Text, default="")


class FileMeta(Base):
    """描述 / 剧情大纲 / 自定义信息（裁剪、旋转、播放区间等），file/copy 共用。"""

    __tablename__ = "file_meta"
    __table_args__ = (
        UniqueConstraint("target_type", "target_id", "key", name="uq_file_meta"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    target_type: Mapped[str] = mapped_column(String(10))
    target_id: Mapped[uuid.UUID] = mapped_column(Uuid, index=True)
    key: Mapped[str] = mapped_column(String(100))
    value: Mapped[str] = mapped_column(Text, default="")
