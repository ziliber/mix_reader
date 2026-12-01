import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.library import Library


async def create(session: AsyncSession, payload: dict) -> Library:
    lib = Library(**payload)
    session.add(lib)
    await session.commit()
    await session.refresh(lib)
    return lib


async def get(session: AsyncSession, library_id: uuid.UUID) -> Library | None:
    return await session.get(Library, library_id)


async def list_all(session: AsyncSession) -> list[Library]:
    result = await session.execute(select(Library).order_by(Library.created_at))
    return list(result.scalars().all())


async def delete(session: AsyncSession, library: Library) -> None:
    await session.delete(library)
    await session.commit()
