import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class TaskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    type: str
    payload: dict
    status: str
    stage: str
    progress: float
    error: str | None
    attempt: int
    max_attempts: int
    cancel_requested: bool
    pause_requested: bool
    lease_owner: str | None
    started_at: datetime | None
    finished_at: datetime | None
    created_at: datetime
    updated_at: datetime


class TaskListOut(BaseModel):
    items: list[TaskOut]
    total: int
    limit: int
    offset: int


class TaskCreate(BaseModel):
    type: str = Field(min_length=1, max_length=50)
    payload: dict = Field(default_factory=dict)
    max_attempts: int = Field(3, ge=1, le=20)


class TaskActionOut(BaseModel):
    id: uuid.UUID
    status: str
    action: str
