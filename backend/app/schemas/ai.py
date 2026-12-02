"""AI 配置、提示词、索引配置的 DTO。"""
import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

# ---------- AI Config（大模型配置，OpenAI 兼容） ----------
AI_PURPOSES = {"chat", "embedding"}


class AIConfigIn(BaseModel):
    name: str | None = Field(default=None, max_length=100)
    base_url: str = Field(min_length=1, max_length=500)
    api_key: str | None = Field(default=None, max_length=500)
    model: str = Field(min_length=1, max_length=200)
    params: dict = Field(default_factory=dict)
    purpose: str = Field(default="chat")

    @field_validator("purpose")
    @classmethod
    def _check_purpose(cls, v: str) -> str:
        if v not in AI_PURPOSES:
            raise ValueError(f"purpose must be one of {AI_PURPOSES}")
        return v


class AIConfigUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    base_url: str | None = Field(default=None, min_length=1, max_length=500)
    api_key: str | None = Field(default=None, max_length=500)
    model: str | None = Field(default=None, min_length=1, max_length=200)
    params: dict | None = None
    purpose: str | None = None

    @field_validator("purpose")
    @classmethod
    def _check_purpose(cls, v: str | None) -> str | None:
        if v is not None and v not in AI_PURPOSES:
            raise ValueError(f"purpose must be one of {AI_PURPOSES}")
        return v


class AIConfigOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    base_url: str
    model: str
    params: dict
    purpose: str
    has_api_key: bool = False
    created_at: datetime
    updated_at: datetime


# ---------- Prompt Template ----------
class PromptTemplateIn(BaseModel):
    key: str = Field(min_length=1, max_length=100)
    content: str = Field(min_length=1)
    description: str | None = Field(default=None, max_length=500)


class PromptTemplateUpdate(BaseModel):
    content: str | None = Field(default=None, min_length=1)
    description: str | None = Field(default=None, max_length=500)


class PromptTemplateOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    key: str
    content: str
    description: str | None
    created_at: datetime
    updated_at: datetime


# ---------- Index Config（向量索引配置） ----------
class IndexConfigIn(BaseModel):
    library_id: uuid.UUID
    embedding_config_id: uuid.UUID
    chunk_size: int = Field(1000, ge=64, le=8192)
    chunk_overlap: int = Field(150, ge=0, le=4096)
    batch_size: int = Field(64, ge=1, le=1024)
    concurrency: int = Field(4, ge=1, le=32)
    max_retries: int = Field(3, ge=0, le=20)
    scope: dict = Field(default_factory=dict)  # {"files": [...], "copies": [...]} 空=全库


class IndexConfigUpdate(BaseModel):
    embedding_config_id: uuid.UUID | None = None
    chunk_size: int | None = Field(default=None, ge=64, le=8192)
    chunk_overlap: int | None = Field(default=None, ge=0, le=4096)
    batch_size: int | None = Field(default=None, ge=1, le=1024)
    concurrency: int | None = Field(default=None, ge=1, le=32)
    max_retries: int | None = Field(default=None, ge=0, le=20)
    scope: dict | None = None


class IndexConfigOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    library_id: uuid.UUID
    embedding_config_id: uuid.UUID | None
    chunk_size: int
    chunk_overlap: int
    batch_size: int
    concurrency: int
    max_retries: int
    scope: dict
    status: str
    created_at: datetime
    updated_at: datetime


# ---------- 索引状态 / 检索 ----------
class IndexChunkHit(BaseModel):
    file_id: uuid.UUID | None
    copy_id: uuid.UUID | None
    title: str
    text: str
    chunk_index: int
    score: float


class SearchOut(BaseModel):
    query: str
    hits: list[IndexChunkHit]