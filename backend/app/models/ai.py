import uuid

from sqlalchemy import JSON, ForeignKey, Integer, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


class AIConfig(TimestampMixin, Base):
    """大模型配置（OpenAI 兼容接口）：purpose ∈ {chat, embedding}。"""

    __tablename__ = "ai_config"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(100))
    base_url: Mapped[str] = mapped_column(String(500))
    api_key_ref: Mapped[str | None] = mapped_column(String(500), nullable=True)
    model: Mapped[str] = mapped_column(String(200))
    params: Mapped[dict] = mapped_column(JSON, default=dict)  # temperature 等
    purpose: Mapped[str] = mapped_column(String(20), default="chat")


class PromptTemplate(TimestampMixin, Base):
    """预设提示词（用户可改）。"""

    __tablename__ = "prompt_template"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    key: Mapped[str] = mapped_column(String(100), unique=True, index=True)
    content: Mapped[str] = mapped_column(Text)
    description: Mapped[str | None] = mapped_column(String(500), nullable=True)


class IndexConfig(TimestampMixin, Base):
    """向量索引配置：范围 / 切分 / 并发 / 重试，embedding 用 OpenAI 兼容接口。"""

    __tablename__ = "index_config"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    library_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("library.id", ondelete="CASCADE"), index=True
    )
    embedding_config_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("ai_config.id", ondelete="SET NULL"), nullable=True
    )
    chunk_size: Mapped[int] = mapped_column(Integer, default=1000)
    chunk_overlap: Mapped[int] = mapped_column(Integer, default=150)
    batch_size: Mapped[int] = mapped_column(Integer, default=64)
    concurrency: Mapped[int] = mapped_column(Integer, default=4)
    max_retries: Mapped[int] = mapped_column(Integer, default=3)
    scope: Mapped[dict] = mapped_column(JSON, default=dict)  # 全库/文件/副本
    status: Mapped[str] = mapped_column(String(20), default="idle")
