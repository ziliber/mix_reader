import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.copy import Copy
from app.models.file import File
from app.models.organization import Tag, Tagging


def _root_file_condition():
    """该文件关联的全部副本：优先按 root_file_id（含链式后代），
    兼容尚未回填 root_file_id 的直接副本。"""
    return (Copy.root_file_id == File.id) | (
        (Copy.source_type == "file") & (Copy.source_id == File.id)
    )


def _copy_count_subq():
    return (
        select(func.count(Copy.id))
        .where(_root_file_condition())
        .correlate(File)
        .scalar_subquery()
    )


async def list_files(
    session: AsyncSession,
    *,
    library_id: uuid.UUID | None,
    media_type: str | None,
    keyword: str | None,
    tag: str | None,
    favorite: bool | None,
    include_missing: bool,
    sort: str,
    order: str,
    limit: int,
    offset: int,
) -> tuple[list[tuple[File, int]], int]:
    stmt = select(File, _copy_count_subq().label("copy_count"))
    count_stmt = select(func.count(File.id))

    if library_id is not None:
        stmt = stmt.where(File.library_id == library_id)
        count_stmt = count_stmt.where(File.library_id == library_id)
    if media_type:
        stmt = stmt.where(File.media_type == media_type)
        count_stmt = count_stmt.where(File.media_type == media_type)
    if keyword:
        like = f"%{keyword}%"
        stmt = stmt.where(File.name.ilike(like) | File.path.ilike(like))
        count_stmt = count_stmt.where(File.name.ilike(like) | File.path.ilike(like))
    if favorite is not None:
        stmt = stmt.where(File.favorite == favorite)
        count_stmt = count_stmt.where(File.favorite == favorite)
    if not include_missing:
        stmt = stmt.where(File.missing.is_(False))
        count_stmt = count_stmt.where(File.missing.is_(False))
    if tag:
        tagged = (
            select(Tagging.target_id)
            .join(Tag, Tagging.tag_id == Tag.id)
            .where(Tagging.target_type == "file", Tag.name == tag)
        )
        stmt = stmt.where(File.id.in_(tagged))
        count_stmt = count_stmt.where(File.id.in_(tagged))

    allowed = {"name", "size", "mtime", "created_at", "updated_at"}
    col = getattr(File, sort if sort in allowed else "name")
    stmt = stmt.order_by(col.asc() if order == "asc" else col.desc(), File.id.asc())
    stmt = stmt.limit(limit).offset(offset)

    total = (await session.execute(count_stmt)).scalar_one()
    rows = (await session.execute(stmt)).all()
    return [(r[0], int(r[1])) for r in rows], int(total)


async def get_with_copy_count(
    session: AsyncSession, file_id: uuid.UUID
) -> tuple[File, int] | None:
    row = (
        await session.execute(
            select(File, _copy_count_subq().label("copy_count")).where(File.id == file_id)
        )
    ).first()
    if row is None:
        return None
    return row[0], int(row[1])


async def count_copies_pointing_to(session: AsyncSession, file_id: uuid.UUID) -> int:
    return int(
        (
            await session.execute(
                select(func.count(Copy.id)).where(
                    (Copy.root_file_id == file_id)
                    | (
                        (Copy.source_type == "file")
                        & (Copy.source_id == file_id)
                    )
                )
            )
        ).scalar_one()
    )
