import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.copy import Copy


async def list_copies(
    session: AsyncSession,
    *,
    source_type: str | None,
    source_id: uuid.UUID | None,
    root_file_id: uuid.UUID | None,
    kind: str | None,
    favorite: bool | None,
    include_orphaned: bool,
    limit: int,
    offset: int,
) -> tuple[list[tuple[Copy, int]], int]:
    c2 = Copy.__table__.alias("c2")
    child = (
        select(func.count())
        .select_from(c2)
        .where((c2.c.source_type == "copy") & (c2.c.source_id == Copy.id))
        .scalar_subquery()
    )
    stmt = select(Copy, child.label("child_count"))
    count_stmt = select(func.count(Copy.id))

    if source_type:
        stmt = stmt.where(Copy.source_type == source_type)
        count_stmt = count_stmt.where(Copy.source_type == source_type)
    if source_id is not None:
        stmt = stmt.where(Copy.source_id == source_id)
        count_stmt = count_stmt.where(Copy.source_id == source_id)
    if root_file_id is not None:
        stmt = stmt.where(Copy.root_file_id == root_file_id)
        count_stmt = count_stmt.where(Copy.root_file_id == root_file_id)
    if kind:
        stmt = stmt.where(Copy.kind == kind)
        count_stmt = count_stmt.where(Copy.kind == kind)
    if favorite is not None:
        stmt = stmt.where(Copy.favorite == favorite)
        count_stmt = count_stmt.where(Copy.favorite == favorite)
    if not include_orphaned:
        stmt = stmt.where(Copy.orphaned.is_(False))
        count_stmt = count_stmt.where(Copy.orphaned.is_(False))

    stmt = stmt.order_by(Copy.created_at.asc(), Copy.id.asc()).limit(limit).offset(offset)
    total = int((await session.execute(count_stmt)).scalar_one())
    rows = (await session.execute(stmt)).all()
    return [(r[0], int(r[1])) for r in rows], total


async def get(session: AsyncSession, copy_id: uuid.UUID) -> Copy | None:
    return await session.get(Copy, copy_id)
