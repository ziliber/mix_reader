import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict


class LibraryIn(BaseModel):
    name: str
    root_uri: str
    protocol: str = "local"
    credentials_ref: str | None = None
    sync_policy: str = "manual"
    auto_sync_interval_s: int = 300


class LibraryUpdate(BaseModel):
    name: str | None = None
    sync_policy: str | None = None
    auto_sync_interval_s: int | None = None
    credentials_ref: str | None = None


class LibraryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    root_uri: str
    protocol: str
    sync_policy: str
    auto_sync_interval_s: int
    status: str
    last_synced_at: datetime | None
    created_at: datetime
    updated_at: datetime
