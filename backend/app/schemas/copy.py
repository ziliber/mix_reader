import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

COPY_KINDS = {
    "novel_excerpt", "novel_format", "image_edit", "video_edit", "format_convert",
}
SOURCE_TYPES = {"file", "copy"}


class CopyIn(BaseModel):
    source_type: str
    source_id: uuid.UUID
    kind: str
    title: str = Field(min_length=1, max_length=300)
    description: str | None = None
    params: dict = Field(default_factory=dict)
    favorite: bool = False
    artifact_path: str | None = None

    @field_validator("source_type")
    @classmethod
    def _check_source_type(cls, v: str) -> str:
        if v not in SOURCE_TYPES:
            raise ValueError("source_type must be 'file' or 'copy'")
        return v

    @field_validator("kind")
    @classmethod
    def _check_kind(cls, v: str) -> str:
        if v not in COPY_KINDS:
            raise ValueError(f"unsupported copy kind: {v}")
        return v


class CopyUpdate(BaseModel):
    # 不允许改 source / kind / root_file_id：副本一旦创建，来源与种类不可变。
    title: str | None = None
    description: str | None = None
    params: dict | None = None
    favorite: bool | None = None


class CopyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    source_type: str
    source_id: uuid.UUID
    root_file_id: uuid.UUID | None
    kind: str
    title: str
    description: str | None
    params: dict
    artifact_path: str | None
    favorite: bool
    orphaned: bool
    child_count: int = 0
    created_at: datetime
    updated_at: datetime


class CopyListOut(BaseModel):
    items: list[CopyOut]
    total: int
    limit: int
    offset: int


class ChainNode(BaseModel):
    id: uuid.UUID
    kind: str
    title: str
    params: dict


class RootFileInfo(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    library_id: uuid.UUID
    name: str
    path: str
    media_type: str


class CopyDetail(CopyOut):
    """详情：含沿链合并后的参数与完整副本链，供前端渲染。"""
    resolved_params: dict
    chain: list[ChainNode]
    root_file: RootFileInfo | None
