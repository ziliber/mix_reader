from collections.abc import AsyncIterator

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import get_settings

settings = get_settings()

# 确保数据目录存在（SQLite 落库需要；对 PostgreSQL 无副作用）。
settings.data_dir_path.mkdir(parents=True, exist_ok=True)

# SQLite 默认；通过 DATABASE_URL 切换 PostgreSQL。SQLite 使用 WAL（迁移/配置阶段设置）。
engine = create_async_engine(settings.database_url, future=True)
SessionLocal = async_sessionmaker(engine, expire_on_commit=False, autoflush=False)


async def get_db() -> AsyncIterator[AsyncSession]:
    async with SessionLocal() as session:
        yield session
