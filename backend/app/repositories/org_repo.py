import uuid

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.copy import Copy
from app.models.file import File
from app.models.organization import (
    Collection,
    CollectionItem,
    Favorite,
    Setting,
    Tag,
    Tagging,
)


# ---------- Tag ----------
async def tag_list(session: AsyncSession) -> list[tuple[Tag, int]]:
    usage = (
        select(func.count(Tagging.id))
        .where(Tagging.tag_id == Tag.id)
        .correlate(Tag)
        .scalar_subquery()
    )
    rows = (await session.execute(select(Tag, usage.label("usage")).order_by(Tag.name))).all()
    return [(r[0], int(r[1])) for r in rows]


async def tag_get(session: AsyncSession, tag_id: uuid.UUID) -> Tag | None:
    return await session.get(Tag, tag_id)


async def tag_get_by_name(session: AsyncSession, name: str) -> Tag | None:
    return (await session.execute(select(Tag).where(Tag.name == name))).scalar_one_or_none()


async def tagging_exists(
    session: AsyncSession, tag_id: uuid.UUID, target_type: str, target_id: uuid.UUID
) -> bool:
    return (
        await session.execute(
            select(func.count(Tagging.id)).where(
                Tagging.tag_id == tag_id,
                Tagging.target_type == target_type,
                Tagging.target_id == target_id,
            )
        )
    ).scalar_one() > 0


async def target_titles(
    session: AsyncSession, targets: list[tuple[str, uuid.UUID]]
) -> dict[tuple[str, uuid.UUID], tuple[str, str | None]]:
    """批量解析 (target_type,target_id) -> (title, media_type)。"""
    result: dict[tuple[str, uuid.UUID], tuple[str, str | None]] = {}
    file_ids = {tid for t, tid in targets if t == "file"}
    copy_ids = {tid for t, tid in targets if t == "copy"}
    if file_ids:
        rows = (await session.execute(select(File).where(File.id.in_(file_ids)))).scalars().all()
        for f in rows:
            result[("file", f.id)] = (f.name, f.media_type)
    if copy_ids:
        rows = (await session.execute(select(Copy).where(Copy.id.in_(copy_ids)))).scalars().all()
        for c in rows:
            result[("copy", c.id)] = (c.title, c.kind)
    return result


# ---------- Collection ----------
async def collection_list(session: AsyncSession) -> list[tuple[Collection, int]]:
    cnt = (
        select(func.count(CollectionItem.id))
        .where(CollectionItem.collection_id == Collection.id)
        .correlate(Collection)
        .scalar_subquery()
    )
    rows = (
        await session.execute(select(Collection, cnt.label("n")).order_by(Collection.created_at))
    ).all()
    return [(r[0], int(r[1])) for r in rows]


async def collection_get(session: AsyncSession, cid: uuid.UUID) -> Collection | None:
    return await session.get(Collection, cid)


# ---------- Config ----------
async def setting_get(session: AsyncSession, key: str, default: str) -> str:
    s = await session.get(Setting, key)
    return s.value if s else default


async def setting_set(session: AsyncSession, key: str, value: str) -> None:
    s = await session.get(Setting, key)
    if s is None:
        session.add(Setting(key=key, value=value))
    else:
        s.value = value
    await session.commit()


# ---------- Favorite ----------
async def favorite_get(session: AsyncSession, target_type: str, target_id: uuid.UUID) -> Favorite | None:
    return (
        await session.execute(
            select(Favorite).where(
                Favorite.target_type == target_type, Favorite.target_id == target_id
            )
        )
    ).scalar_one_or_none()


async def favorite_set_bool(session: AsyncSession, target_type: str, target_id: uuid.UUID, value: bool) -> None:
    """favorite 布尔镜像变更时同步到独立收藏表：true=存在记录，false=删除记录。"""
    existing = await favorite_get(session, target_type, target_id)
    if value:
        if existing is None:
            session.add(Favorite(target_type=target_type, target_id=target_id, note=None))
    else:
        if existing is not None:
            await session.execute(
                delete(Favorite).where(Favorite.target_type == target_type, Favorite.target_id == target_id)
            )
