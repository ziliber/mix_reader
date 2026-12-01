import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict


class FileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    library_id: uuid.UUID
    path: str
    name: str
    media_type: str
    mime_type: str | None
    size: int
    mtime: datetime | None
    content_hash: str | None
    description: str | None
    favorite: bool
    missing: bool
    simplify: bool
    copy_count: int = 0
    created_at: datetime
    updated_at: datetime


class FileUpdate(BaseModel):
    # name 仅改展示名（不动物理文件）；path 为库内相对路径，触发物理移动。
    name: str | None = None
    path: str | None = None
    description: str | None = None
    favorite: bool | None = None
    simplify: bool | None = None


class FileListOut(BaseModel):
    items: list[FileOut]
    total: int
    limit: int
    offset: int


class TextOut(BaseModel):
    file_id: uuid.UUID
    encoding: str
    offset: int
    limit: int
    total_paragraphs: int
    paragraphs: list[str]
    simplify: bool


class DeleteResult(BaseModel):
    deleted: bool
    physical: bool
    orphaned_copies: int
