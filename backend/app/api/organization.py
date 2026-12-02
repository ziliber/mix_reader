import uuid

from fastapi import APIRouter, Depends
from sqlalchemy import delete as sa_delete
from sqlalchemy import func, select, update as sa_update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_db
from app.core.errors import ConflictError, NotFoundError
from app.models.copy import Copy
from app.models.file import File
from app.models.organization import (
    Collection,
    CollectionItem,
    Favorite,
    History,
    Tag,
    Tagging,
)
from app.repositories import org_repo
from app.schemas.organization import (
    CollectionIn,
    CollectionItemIn,
    CollectionItemOut,
    CollectionOut,
    CollectionUpdate,
    ConfigOut,
    ConfigUpdate,
    FavoriteCreate,
    FavoriteOut,
    FavoriteUpdate,
    HistoryIn,
    HistoryOut,
    TagIn,
    TagListOut,
    TagOut,
    TagTarget,
)

router = APIRouter(tags=["organization"])


async def _validate_target(session: AsyncSession, target_type: str, target_id: uuid.UUID) -> None:
    model = File if target_type == "file" else Copy
    if await session.get(model, target_id) is None:
        raise NotFoundError(f"{target_type} not found")


# ---------- Tags ----------
@router.get("/tags", response_model=TagListOut)
async def list_tags(session: AsyncSession = Depends(get_db)):
    rows = await org_repo.tag_list(session)
    items = [TagOut.model_validate(t).model_copy(update={"usage_count": n}) for t, n in rows]
    return TagListOut(items=items, total=len(items))


@router.post("/tags", response_model=TagOut, status_code=201)
async def create_tag(payload: TagIn, session: AsyncSession = Depends(get_db)):
    if await org_repo.tag_get_by_name(session, payload.name) is not None:
        raise ConflictError("Tag name already exists")
    tag = Tag(name=payload.name, color=payload.color)
    session.add(tag)
    await session.commit()
    await session.refresh(tag)
    return TagOut.model_validate(tag)


@router.delete("/tags/{tag_id}", status_code=204)
async def delete_tag(tag_id: uuid.UUID, session: AsyncSession = Depends(get_db)):
    tag = await org_repo.tag_get(session, tag_id)
    if tag is None:
        raise NotFoundError("Tag not found")
    await session.delete(tag)
    await session.commit()


@router.post("/tags/{tag_id}/attach", status_code=201)
async def attach_tag(
    tag_id: uuid.UUID, payload: TagTarget, session: AsyncSession = Depends(get_db)
):
    tag = await org_repo.tag_get(session, tag_id)
    if tag is None:
        raise NotFoundError("Tag not found")
    await _validate_target(session, payload.target_type, payload.target_id)
    if await org_repo.tagging_exists(session, tag_id, payload.target_type, payload.target_id):
        raise ConflictError("Already tagged")
    session.add(
        Tagging(tag_id=tag_id, target_type=payload.target_type, target_id=payload.target_id)
    )
    await session.commit()
    return {"attached": True}


@router.delete("/tags/{tag_id}/attach", status_code=204)
async def detach_tag(
    tag_id: uuid.UUID, payload: TagTarget, session: AsyncSession = Depends(get_db)
):
    await session.execute(
        sa_delete(Tagging).where(
            Tagging.tag_id == tag_id,
            Tagging.target_type == payload.target_type,
            Tagging.target_id == payload.target_id,
        )
    )
    await session.commit()


@router.get("/tags/{tag_id}/targets")
async def tag_targets(tag_id: uuid.UUID, session: AsyncSession = Depends(get_db)):
    tag = await org_repo.tag_get(session, tag_id)
    if tag is None:
        raise NotFoundError("Tag not found")
    rows = (
        await session.execute(select(Tagging).where(Tagging.tag_id == tag_id))
    ).scalars().all()
    targets = [(r.target_type, r.target_id) for r in rows]
    titles = await org_repo.target_titles(session, targets)
    return [
        {
            "target_type": t, "target_id": str(tid),
            "title": titles.get((t, tid), ("(已删除)", None))[0],
            "media_type": titles.get((t, tid), (None, None))[1],
        }
        for t, tid in targets
    ]


# ---------- Collections ----------
@router.get("/collections", response_model=list[CollectionOut])
async def list_collections(session: AsyncSession = Depends(get_db)):
    rows = await org_repo.collection_list(session)
    return [CollectionOut.model_validate(c).model_copy(update={"item_count": n}) for c, n in rows]


@router.post("/collections", response_model=CollectionOut, status_code=201)
async def create_collection(payload: CollectionIn, session: AsyncSession = Depends(get_db)):
    c = Collection(name=payload.name, description=payload.description)
    session.add(c)
    await session.commit()
    await session.refresh(c)
    return CollectionOut.model_validate(c)


@router.patch("/collections/{cid}", response_model=CollectionOut)
async def update_collection(
    cid: uuid.UUID, payload: CollectionUpdate, session: AsyncSession = Depends(get_db)
):
    c = await org_repo.collection_get(session, cid)
    if c is None:
        raise NotFoundError("Collection not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(c, k, v)
    await session.commit()
    await session.refresh(c)
    n = int((await session.execute(
        select(func.count(CollectionItem.id)).where(CollectionItem.collection_id == cid)
    )).scalar_one())
    return CollectionOut.model_validate(c).model_copy(update={"item_count": n})


@router.delete("/collections/{cid}", status_code=204)
async def delete_collection(cid: uuid.UUID, session: AsyncSession = Depends(get_db)):
    c = await org_repo.collection_get(session, cid)
    if c is None:
        raise NotFoundError("Collection not found")
    await session.execute(sa_delete(CollectionItem).where(CollectionItem.collection_id == cid))
    await session.delete(c)
    await session.commit()


@router.get("/collections/{cid}/items", response_model=list[CollectionItemOut])
async def collection_items(cid: uuid.UUID, session: AsyncSession = Depends(get_db)):
    c = await org_repo.collection_get(session, cid)
    if c is None:
        raise NotFoundError("Collection not found")
    rows = (
        await session.execute(
            select(CollectionItem).where(CollectionItem.collection_id == cid)
            .order_by(CollectionItem.position, CollectionItem.id)
        )
    ).scalars().all()
    targets = [(r.target_type, r.target_id) for r in rows]
    titles = await org_repo.target_titles(session, targets)
    return [
        CollectionItemOut(
            id=r.id, collection_id=r.collection_id, target_type=r.target_type,
            target_id=r.target_id, position=r.position,
            title=titles.get((r.target_type, r.target_id), ("(已删除)", None))[0],
        )
        for r in rows
    ]


@router.post("/collections/{cid}/items", response_model=CollectionItemOut, status_code=201)
async def add_collection_item(
    cid: uuid.UUID, payload: CollectionItemIn, session: AsyncSession = Depends(get_db)
):
    c = await org_repo.collection_get(session, cid)
    if c is None:
        raise NotFoundError("Collection not found")
    await _validate_target(session, payload.target_type, payload.target_id)
    exists = (await session.execute(
        select(func.count(CollectionItem.id)).where(
            CollectionItem.collection_id == cid,
            CollectionItem.target_type == payload.target_type,
            CollectionItem.target_id == payload.target_id,
        )
    )).scalar_one()
    if exists:
        raise ConflictError("Already in collection")
    item = CollectionItem(
        collection_id=cid, target_type=payload.target_type,
        target_id=payload.target_id, position=payload.position,
    )
    session.add(item)
    await session.commit()
    await session.refresh(item)
    titles = await org_repo.target_titles(session, [(item.target_type, item.target_id)])
    return CollectionItemOut(
        id=item.id, collection_id=item.collection_id, target_type=item.target_type,
        target_id=item.target_id, position=item.position,
        title=titles.get((item.target_type, item.target_id), ("(已删除)", None))[0],
    )


@router.delete("/collections/{cid}/items", status_code=204)
async def remove_collection_item(
    cid: uuid.UUID, payload: TagTarget, session: AsyncSession = Depends(get_db)
):
    await session.execute(
        sa_delete(CollectionItem).where(
            CollectionItem.collection_id == cid,
            CollectionItem.target_type == payload.target_type,
            CollectionItem.target_id == payload.target_id,
        )
    )
    await session.commit()


# ---------- Favorites ----------
def _target_model(target_type: str):
    return File if target_type == "file" else Copy


async def _sync_favorite_mirror(session: AsyncSession, target_type: str, target_id: uuid.UUID, value: bool) -> None:
    """收藏状态落库时，同步 file/copy 的 favorite 布尔镜像（供列表筛选/星标图标使用）。"""
    model = _target_model(target_type)
    obj = await session.get(model, target_id)
    if obj is not None and obj.favorite != value:
        obj.favorite = value


async def _favorite_out(session: AsyncSession, fav: Favorite) -> FavoriteOut:
    titles = await org_repo.target_titles(session, [(fav.target_type, fav.target_id)])
    title, media_type = titles.get((fav.target_type, fav.target_id), ("(已删除)", None))
    return FavoriteOut(
        target_type=fav.target_type,
        target_id=fav.target_id,
        title=title,
        media_type=media_type,
        note=fav.note,
        created_at=fav.created_at,
    )


@router.get("/favorites", response_model=list[FavoriteOut])
async def list_favorites(session: AsyncSession = Depends(get_db)):
    rows = (
        await session.execute(select(Favorite).order_by(Favorite.created_at.desc()))
    ).scalars().all()
    return [await _favorite_out(session, r) for r in rows]


@router.post("/favorites", response_model=FavoriteOut, status_code=201)
async def create_favorite(payload: FavoriteCreate, session: AsyncSession = Depends(get_db)):
    await _validate_target(session, payload.target_type, payload.target_id)
    existing = (
        await session.execute(
            select(Favorite).where(
                Favorite.target_type == payload.target_type,
                Favorite.target_id == payload.target_id,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        raise ConflictError("already favorited")
    fav = Favorite(
        target_type=payload.target_type,
        target_id=payload.target_id,
        note=payload.note,
    )
    session.add(fav)
    await _sync_favorite_mirror(session, payload.target_type, payload.target_id, True)
    await session.commit()
    await session.refresh(fav)
    return await _favorite_out(session, fav)


@router.patch("/favorites/{target_type}/{target_id}", response_model=FavoriteOut)
async def update_favorite(
    target_type: str, target_id: uuid.UUID, payload: FavoriteUpdate, session: AsyncSession = Depends(get_db)
):
    # 用核心 UPDATE 语句（而非 ORM 对象更新），避免对迁移/存量记录触发 StaleDataError。
    values: dict = {}
    if "note" in payload.model_dump():
        values["note"] = payload.note
    result = await session.execute(
        sa_update(Favorite)
        .where(Favorite.target_type == target_type, Favorite.target_id == target_id)
        .values(**values)
    )
    if result.rowcount == 0:
        raise NotFoundError("favorite not found")
    await session.commit()
    fav = (
        await session.execute(
            select(Favorite).where(Favorite.target_type == target_type, Favorite.target_id == target_id)
        )
    ).scalar_one()
    return await _favorite_out(session, fav)


@router.delete("/favorites", status_code=204)
async def remove_favorite(
    target_type: str, target_id: uuid.UUID, session: AsyncSession = Depends(get_db)
):
    await session.execute(
        sa_delete(Favorite).where(Favorite.target_type == target_type, Favorite.target_id == target_id)
    )
    await _sync_favorite_mirror(session, target_type, target_id, False)
    await session.commit()


# ---------- History ----------
@router.get("/history", response_model=list[HistoryOut])
async def list_history(session: AsyncSession = Depends(get_db)):
    limit = int(await org_repo.setting_get(session, "history_limit", "20"))
    rows = (
        await session.execute(select(History).order_by(History.visited_at.desc()).limit(limit))
    ).scalars().all()
    targets = [(r.target_type, r.target_id) for r in rows]
    titles = await org_repo.target_titles(session, targets)
    return [
        HistoryOut.model_validate(r).model_copy(
            update={"title": titles.get((r.target_type, r.target_id), ("(已删除)", None))[0]}
        )
        for r in rows
    ]


@router.post("/history", response_model=HistoryOut, status_code=201)
async def add_history(payload: HistoryIn, session: AsyncSession = Depends(get_db)):
    await _validate_target(session, payload.target_type, payload.target_id)
    # 同一 target 只保留最新一条：先删旧记录。
    await session.execute(sa_delete(History).where(
        History.target_type == payload.target_type, History.target_id == payload.target_id
    ))
    h = History(
        target_type=payload.target_type,
        target_id=payload.target_id,
        position=payload.position,
    )
    session.add(h)
    await session.commit()
    # 超出上限的旧记录清理。
    limit = int(await org_repo.setting_get(session, "history_limit", "20"))
    stale = (
        await session.execute(
            select(History.id).order_by(History.visited_at.desc()).offset(limit)
        )
    ).scalars().all()
    if stale:
        await session.execute(sa_delete(History).where(History.id.in_(stale)))
        await session.commit()
    await session.refresh(h)
    titles = await org_repo.target_titles(session, [(h.target_type, h.target_id)])
    return HistoryOut.model_validate(h).model_copy(
        update={"title": titles.get((h.target_type, h.target_id), ("(已删除)", None))[0]}
    )


@router.delete("/history", status_code=204)
async def clear_history(
    target_type: str | None = None,
    target_id: uuid.UUID | None = None,
    session: AsyncSession = Depends(get_db),
):
    stmt = sa_delete(History)
    if target_type:
        stmt = stmt.where(History.target_type == target_type)
    if target_id:
        stmt = stmt.where(History.target_id == target_id)
    await session.execute(stmt)
    await session.commit()


# ---------- Config ----------
@router.get("/config", response_model=ConfigOut)
async def get_config(session: AsyncSession = Depends(get_db)):
    return ConfigOut(
        history_limit=int(await org_repo.setting_get(session, "history_limit", "20")),
        default_sort=await org_repo.setting_get(session, "default_sort", "name"),
    )


@router.put("/config", response_model=ConfigOut)
async def update_config(payload: ConfigUpdate, session: AsyncSession = Depends(get_db)):
    data = payload.model_dump(exclude_unset=True)
    for key, value in data.items():
        text = "1" if value is True else ("0" if value is False else str(value))
        await org_repo.setting_set(session, key, text)
    return await get_config(session)
