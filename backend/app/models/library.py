import uuid
from datetime import datetime

from sqlalchemy import DateTime, Integer, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin


class Library(TimestampMixin, Base):
    """阅读库：以目录为单位，协议可为 local / smb / webdav。"""

    __tablename__ = "library"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(200))
    root_uri: Mapped[str] = mapped_column(String(1000))
    protocol: Mapped[str] = mapped_column(String(20), default="local")
    credentials_ref: Mapped[str | None] = mapped_column(String(500), nullable=True)
    sync_policy: Mapped[str] = mapped_column(String(20), default="manual")
    auto_sync_interval_s: Mapped[int] = mapped_column(Integer, default=300)
    status: Mapped[str] = mapped_column(String(20), default="idle")
    last_synced_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    files: Mapped[list["File"]] = relationship(  # noqa: F821
        back_populates="library", cascade="all, delete-orphan"
    )
