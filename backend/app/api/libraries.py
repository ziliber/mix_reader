import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_db
from app.core.errors import NotFoundError
from app.models.file import File
from app.models.library import Library
from app.models.task import Task
from app.repositories import library_repo
from app.schemas.library import LibraryIn, LibraryOut, LibraryUpdate
from app.services.filesystem import get_filesystem
from app.services.media import media_type_for

router = APIRouter(prefix="/libraries", tags=["libraries"])


def _to_dt(m) -> datetime | None:
    """fsspec 的 mtime 可能是 datetime 或 epoch 秒，统一为 UTC datetime。"""
    if m is None:
        return None
    if isinstance(m, datetime):
        return m
    if isinstance(m, (int, float)):
        return datetime.fromtimestamp(m, tz=UTC)
    return None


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


# ---------- 目录树浏览（纯文件系统实时读取，数据库仅按需提供已访问文件的标识）----------

def _rel_path(root: str, path: str) -> str:
    return path[len(root):].lstrip("/") if path.startswith(root) else path.lstrip("/")


class TreeEntryFile(BaseModel):
    name: str
    path: str  # 相对库根的路径
    size: int
    media_type: str
    file_id: uuid.UUID | None = None  # 已入库则有（用于打开/收藏/副本），未入库为 None
    missing: bool = False


class TreeOut(BaseModel):
    path: str  # 当前相对路径
    dirs: list[str]
    parent: str
    files: list[TreeEntryFile]


async def _load_indexed_paths(
    session: AsyncSession, lib: Library, prefix: str
) -> dict[str, File]:
    """返回该目录下（直接子级）已在数据库中建档的 File，按相对路径索引。

    同时把祖先路径下记录的 missing 清理掉（文件系统实时为准）。"""
    like = f"{prefix}%" if prefix else "%"
    res = await session.execute(
        select(File)
        .where(File.library_id == lib.id, File.path.like(like))
    )
    return {f.path: f for f in res.scalars().all() if "/" not in f.path[len(prefix):].lstrip("/")}


@router.get("/{library_id}/tree", response_model=TreeOut)
async def tree_library(
    library_id: uuid.UUID,
    path: str = "",
    session: AsyncSession = Depends(get_db),
):
    """实时读取文件系统，返回当前目录的子目录与文件（不依赖全量入库）。

    - 目录/文件来自 fs.ls（实时磁盘状态）；
    - 文件仅在已按需入库时带 file_id（否则为 null，前端打开前先 ensure-file）。
    """
    lib = await _get_or_404(session, library_id)
    fs = get_filesystem(lib)
    root = lib.root_uri.rstrip("/")
    rel = path.strip("/")
    target = f"{root}/{rel}" if rel else root
    try:
        entries = fs.ls(target, detail=True)
    except Exception as exc:
        raise NotFoundError(f"目录读取失败：{exc}") from exc

    prefix = f"{rel}/" if rel else ""
    indexed = await _load_indexed_paths(session, lib, prefix)

    dirs: list[str] = []
    files: list[TreeEntryFile] = []
    for e in entries:
        name = e.get("name", "").rsplit("/", 1)[-1]
        if not name or name.startswith("."):
            # 隐藏文件/`.`/`..` 一律不展示，避免递归困惑
            continue
        child_rel = f"{prefix}{name}"
        if e.get("type") == "directory":
            dirs.append(name)
        else:
            f_db = indexed.get(child_rel)
            try:
                mtime = e.get("mtime")
                from datetime import datetime as _dt

                files.append(
                    TreeEntryFile(
                        name=name,
                        path=child_rel,
                        size=int(e.get("size") or 0),
                        media_type=media_type_for(child_rel),
                        file_id=f_db.id if f_db else None,
                        missing=bool(f_db.missing) if f_db else False,
                    )
                )
                del mtime, _dt
            except Exception:  # noqa: BLE001 - 单项异常不阻断整个目录
                continue
    return TreeOut(
        path=rel,
        parent=rel.rsplit("/", 1)[0] if "/" in rel else "",
        dirs=sorted(dirs),
        files=sorted(files, key=lambda x: x.name),
    )


class EnsureFileIn(BaseModel):
    path: str = Field(min_length=1, max_length=2000)


class EnsureFileOut(BaseModel):
    file_id: uuid.UUID
    media_type: str
    created: bool


@router.post("/{library_id}/ensure-file", response_model=EnsureFileOut)
async def ensure_file(
    library_id: uuid.UUID,
    payload: EnsureFileIn,
    session: AsyncSession = Depends(get_db),
):
    """点开文件时即时入库（只建该文件，不扫描全库），返回稳定的 file_id 供阅读/元数据使用。

    该文件实时读取磁盘交叉验证存在性；不存在则提示失效。"""
    lib = await _get_or_404(session, library_id)
    fs = get_filesystem(lib)
    rel = payload.path.strip("/")
    abs_path = f"{lib.root_uri.rstrip('/')}/{rel}"
    if not fs.exists(abs_path):
        raise NotFoundError(f"文件在磁盘上不存在：{rel}（可能已被移动或删除）")

    f = (
        await session.execute(
            select(File).where(File.library_id == lib.id, File.path == rel)
        )
    ).scalar_one_or_none()
    created = f is None
    if f is None:
        info = fs.info(abs_path)
        f = File(
            library_id=lib.id,
            path=rel,
            name=rel.rsplit("/", 1)[-1],
            media_type=media_type_for(rel),
            size=int(info.get("size") or 0),
            mtime=_to_dt(info.get("mtime")),
            missing=False,
        )
        session.add(f)
    else:
        f.missing = False
        # 若大小/类型因磁盘变化，刷新元数据
        info = fs.info(abs_path)
        f.size = int(info.get("size") or f.size)
        f.media_type = media_type_for(rel)
    await session.commit()
    await session.refresh(f)
    return EnsureFileOut(file_id=f.id, media_type=f.media_type, created=created)
