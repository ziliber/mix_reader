import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_db
from app.core.errors import NotFoundError
from app.models.copy import Copy
from app.repositories import copy_repo, org_repo
from app.schemas.copy import (
    ChainNode,
    CopyDetail,
    CopyIn,
    CopyListOut,
    CopyOut,
    CopyUpdate,
    RootFileInfo,
)
from app.services import copy_service as svc

router = APIRouter(prefix="/copies", tags=["copies"])


async def _get(session: AsyncSession, copy_id: uuid.UUID) -> Copy:
    c = await copy_repo.get(session, copy_id)
    if c is None:
        raise NotFoundError("Copy not found")
    return c


def _out(c: Copy, child_count: int = 0) -> CopyOut:
    return CopyOut.model_validate(c).model_copy(update={"child_count": child_count})


async def _detail(session: AsyncSession, c: Copy, child_count: int = 0) -> CopyDetail:
    resolved = await svc.resolve_chain(session, c)
    base = _out(c, child_count).model_dump()
    return CopyDetail(
        **base,
        resolved_params=resolved.resolved_params,
        chain=[
            ChainNode(id=n.id, kind=n.kind, title=n.title, params=n.params or {})
            for n in resolved.chain
        ],
        root_file=(
            RootFileInfo.model_validate(resolved.root_file)
            if resolved.root_file is not None
            else None
        ),
    )


@router.post("", response_model=CopyDetail, status_code=201)
async def create_copy(payload: CopyIn, session: AsyncSession = Depends(get_db)):
    await svc.validate_source(session, payload.source_type, payload.source_id)
    root_file_id = await svc.compute_root_file_id(
        session, payload.source_type, payload.source_id
    )
    # 基于副本再建且 params 为空 = 完全继承父参数；校验应针对「沿链合并后」的结果，
    # 而不是空 dict，否则合法的继承型副本会被误拒。
    merged_for_check = dict(payload.params)
    if payload.source_type == "copy":
        parent = await copy_repo.get(session, payload.source_id)
        if parent is not None:
            parent_resolved = await svc.resolve_chain(session, parent)
            merged_for_check = svc.deep_merge(
                parent_resolved.resolved_params, payload.params
            )
    svc.validate_params(payload.kind, merged_for_check)
    c = Copy(
        source_type=payload.source_type,
        source_id=payload.source_id,
        root_file_id=root_file_id,
        kind=payload.kind,
        title=payload.title,
        description=payload.description,
        params=payload.params,
        favorite=payload.favorite,
        artifact_path=payload.artifact_path,
    )
    session.add(c)
    await session.commit()
    await session.refresh(c)
    return await _detail(session, c)


@router.get("", response_model=CopyListOut)
async def list_copies(
    source_type: str | None = None,
    source_id: uuid.UUID | None = None,
    root_file_id: uuid.UUID | None = None,
    kind: str | None = None,
    favorite: bool | None = None,
    include_orphaned: bool = False,
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    session: AsyncSession = Depends(get_db),
):
    rows, total = await copy_repo.list_copies(
        session,
        source_type=source_type,
        source_id=source_id,
        root_file_id=root_file_id,
        kind=kind,
        favorite=favorite,
        include_orphaned=include_orphaned,
        limit=limit,
        offset=offset,
    )
    return CopyListOut(
        items=[_out(c, cc) for c, cc in rows], total=total, limit=limit, offset=offset
    )


@router.get("/{copy_id}", response_model=CopyDetail)
async def get_copy(copy_id: uuid.UUID, session: AsyncSession = Depends(get_db)):
    c = await _get(session, copy_id)
    cc = await svc.child_count(session, copy_id)
    return await _detail(session, c, cc)


@router.get("/{copy_id}/render", response_model=CopyDetail)
async def render_copy(copy_id: uuid.UUID, session: AsyncSession = Depends(get_db)):
    """前端打开副本时的渲染上下文：链合并参数 + 根文件信息。"""
    c = await _get(session, copy_id)
    cc = await svc.child_count(session, copy_id)
    return await _detail(session, c, cc)


@router.patch("/{copy_id}", response_model=CopyDetail)
async def update_copy(
    copy_id: uuid.UUID, payload: CopyUpdate, session: AsyncSession = Depends(get_db)
):
    c = await _get(session, copy_id)
    data = payload.model_dump(exclude_unset=True)
    fav_pending = data.pop("favorite", None)
    if "params" in data and data["params"] is not None:
        svc.validate_params(c.kind, data["params"])
    for key, value in data.items():
        setattr(c, key, value)
    if fav_pending is not None:
        c.favorite = fav_pending
        await org_repo.favorite_set_bool(session, "copy", copy_id, fav_pending)
    await session.commit()
    await session.refresh(c)
    cc = await svc.child_count(session, copy_id)
    return await _detail(session, c, cc)


@router.delete("/{copy_id}", status_code=204)
async def delete_copy(copy_id: uuid.UUID, session: AsyncSession = Depends(get_db)):
    """仅删除元数据与参数（P1）；直接子副本 reparent 到父来源，保证链不断裂。"""
    c = await _get(session, copy_id)
    children = (
        (
            await session.execute(
                select(Copy).where(
                    Copy.source_type == "copy", Copy.source_id == copy_id
                )
            )
        )
        .scalars()
        .all()
    )
    if children:
        await session.execute(
            update(Copy)
            .where(Copy.id.in_([ch.id for ch in children]))
            .values(source_type=c.source_type, source_id=c.source_id)
        )
    await org_repo.favorite_set_bool(session, "copy", copy_id, False)
    await session.delete(c)
    await session.commit()
