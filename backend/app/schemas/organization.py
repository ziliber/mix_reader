import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

TARGET_TYPES = {"file", "copy"}


class TagIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    color: str | None = None


class TagOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    color: str | None
    usage_count: int = 0


class TagListOut(BaseModel):
    items: list[TagOut]
    total: int


class TagTarget(BaseModel):
    target_type: str
    target_id: uuid.UUID

    @field_validator("target_type")
    @classmethod
    def _check(cls, v: str) -> str:
        if v not in TARGET_TYPES:
            raise ValueError("target_type must be 'file' or 'copy'")
        return v


class CollectionIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str | None = None


class CollectionUpdate(BaseModel):
    name: str | None = None
    description: str | None = None


class CollectionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    description: str | None
    item_count: int = 0
    created_at: datetime
    updated_at: datetime


class CollectionItemIn(TagTarget):
    position: int = 0


class CollectionItemOut(BaseModel):
    id: uuid.UUID
    collection_id: uuid.UUID
    target_type: str
    target_id: uuid.UUID
    position: int
    title: str | None = None


class HistoryIn(TagTarget):
    position: dict = Field(default_factory=dict)


class HistoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    target_type: str
    target_id: uuid.UUID
    position: dict
    visited_at: datetime
    title: str | None = None


class FavoriteOut(BaseModel):
    target_type: str
    target_id: uuid.UUID
    title: str
    media_type: str | None
    note: str | None = None
    created_at: datetime | None = None


class FavoriteCreate(BaseModel):
    target_type: str
    target_id: uuid.UUID
    note: str | None = None


class FavoriteUpdate(BaseModel):
    note: str | None = None


class ConfigOut(BaseModel):
    history_limit: int
    default_sort: str


class ConfigUpdate(BaseModel):
    history_limit: int | None = Field(default=None, ge=1, le=1000)
    default_sort: str | None = Field(
        default=None, pattern="^(name|size|mtime|created_at|updated_at)$"
    )
