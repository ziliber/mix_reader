"""库同步：fsspec 快照 diff（新增 / 更新 / missing），更新 last_synced_at。"""

from collections.abc import Callable
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.file import File
from app.models.library import Library
from app.services.filesystem import get_filesystem
from app.services.media import is_supported, media_type_for


def _to_dt(m) -> datetime | None:
    if m is None:
        return None
    if isinstance(m, datetime):
        return m
    return datetime.fromtimestamp(m, tz=UTC)


def _rel(root: str, path: str) -> str:
    if path.startswith(root):
        return path[len(root):].lstrip("/")
    return path.lstrip("/")


async def scan_library(
    session: AsyncSession,
    library: Library,
    progress_cb: Callable[[int, int], None] | None = None,
) -> dict:
    fs = get_filesystem(library)
    root = library.root_uri

    remote: dict[str, dict] = {}
    for path in fs.find(root):
        if not is_supported(path):
            continue
        info = fs.info(path)
        if info.get("type") == "directory":
            continue
        remote[_rel(root, path)] = {
            "size": info.get("size", 0),
            "mtime": _to_dt(info.get("mtime")),
        }

    total = max(len(remote), 1)
    result = await session.execute(select(File).where(File.library_id == library.id))
    db_files = {f.path: f for f in result.scalars().all()}

    for count, (rel, info) in enumerate(remote.items(), start=1):
        name = rel.rsplit("/", 1)[-1]
        existing = db_files.get(rel)
        if existing is None:
            session.add(
                File(
                    library_id=library.id,
                    path=rel,
                    name=name,
                    media_type=media_type_for(rel),
                    size=info["size"],
                    mtime=info["mtime"],
                    missing=False,
                )
            )
        else:
            existing.missing = False
            if existing.size != info["size"] or existing.mtime != info["mtime"]:
                existing.size = info["size"]
                existing.mtime = info["mtime"]
                existing.media_type = media_type_for(rel)
        if progress_cb and count % 20 == 0:
            progress_cb(count, total)

    for rel, f in db_files.items():
        if rel not in remote:
            f.missing = True

    library.last_synced_at = datetime.now(UTC)
    library.status = "idle"
    await session.commit()
    if progress_cb:
        progress_cb(total, total)
    return {"scanned": len(remote)}
