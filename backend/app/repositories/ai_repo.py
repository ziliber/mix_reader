"""AI 配置 / 提示词 / 索引配置的仓储层。"""
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.ai import AIConfig, IndexConfig, PromptTemplate


# ---------- AI Config ----------
async def ai_config_list(session: AsyncSession) -> list[AIConfig]:
    return (await session.execute(select(AIConfig).order_by(AIConfig.name))).scalars().all()


async def ai_config_get(session: AsyncSession, cid: uuid.UUID) -> AIConfig | None:
    return await session.get(AIConfig, cid)


async def ai_config_get_by_purpose(
    session: AsyncSession, purpose: str
) -> AIConfig | None:
    return (
        await session.execute(
            select(AIConfig).where(AIConfig.purpose == purpose).order_by(AIConfig.updated_at.desc())
        )
    ).scalars().first()


# ---------- Prompt Template ----------
async def prompt_list(session: AsyncSession) -> list[PromptTemplate]:
    rows = await session.execute(select(PromptTemplate).order_by(PromptTemplate.key))
    return list(rows.scalars().all())


async def prompt_get(session: AsyncSession, key: str) -> PromptTemplate | None:
    return (
        await session.execute(select(PromptTemplate).where(PromptTemplate.key == key))
    ).scalar_one_or_none()


# ---------- Index Config ----------
async def index_config_get(
    session: AsyncSession, library_id: uuid.UUID
) -> IndexConfig | None:
    return (
        await session.execute(
            select(IndexConfig).where(IndexConfig.library_id == library_id)
        )
    ).scalar_one_or_none()