import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_db
from app.core.errors import NotFoundError
from app.models.task import Task
from app.repositories import library_repo
from app.schemas.library import LibraryIn, LibraryOut, LibraryUpdate
from app.services.filesystem import get_filesystem

router = APIRouter(prefix="/libraries", tags=["libraries"])


async def _get_or_404(session: AsyncSession, library_id: uuid.UUID):
    lib = await library_repo.get(session, library_id)
    if lib is None:
        raise NotFoundError("Library not found")
    return lib


@router.post("", response_model=LibraryOut, status_code=201)
async def create_library(
    payload: LibraryIn, session: AsyncSession = Depends(get_db)
):
    return await library_repo.create(session, payload.model_dump())


@router.get("", response_model=list[LibraryOut])
async def list_libraries(session: AsyncSession = Depends(get_db)):
    return await library_repo.list_all(session)


@router.get("/{library_id}", response_model=LibraryOut)
async def get_library(library_id: uuid.UUID, session: AsyncSession = Depends(get_db)):
    return await _get_or_404(session, library_id)


@router.patch("/{library_id}", response_model=LibraryOut)
async def update_library(
    library_id: uuid.UUID,
    payload: LibraryUpdate,
    session: AsyncSession = Depends(get_db),
):
    lib = await _get_or_404(session, library_id)
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(lib, key, value)
    await session.commit()
    await session.refresh(lib)
    return lib


@router.delete("/{library_id}", status_code=204)
async def delete_library(library_id: uuid.UUID, session: AsyncSession = Depends(get_db)):
    lib = await _get_or_404(session, library_id)
    await library_repo.delete(session, lib)


@router.post("/{library_id}/sync", status_code=202)
async def sync_library(library_id: uuid.UUID, session: AsyncSession = Depends(get_db)):
    await _get_or_404(session, library_id)
    task = Task(type="scan_library", payload={"library_id": str(library_id)})
    session.add(task)
    await session.commit()
    await session.refresh(task)
    return {"task_id": str(task.id), "status": task.status}


@router.get("/{library_id}/browse")
async def browse_library(
    library_id: uuid.UUID, path: str = "", session: AsyncSession = Depends(get_db)
):
    lib = await _get_or_404(session, library_id)
    fs = get_filesystem(lib)
    root = lib.root_uri.rstrip("/")
    target = f"{root}/{path.strip('/')}" if path else root
    try:
        entries = fs.ls(target, detail=True)
    except Exception as exc:
        raise NotFoundError(f"Browse failed: {exc}") from exc
    return [
        {
            "name": e.get("name", "").rsplit("/", 1)[-1],
            "path": e.get("name", ""),
            "type": e.get("type", "file"),
            "size": e.get("size"),
        }
        for e in entries
    ]
