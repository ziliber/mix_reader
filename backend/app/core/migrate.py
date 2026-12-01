"""数据库自动迁移：应用启动时把 schema 升级到最新（head）。

生产容器部署的关键一环——镜像首次启动时数据库可能为空或不一致，
这里用 Alembic 编程式 API 在 lifespan 中执行 `upgrade head`，保证
「容器启动即就绪」。运行环境需包含 `migrations/` 目录（Dockerfile 负责 COPY）。
"""
from __future__ import annotations

import logging
from pathlib import Path

from alembic import command
from alembic.config import Config

from app.core.config import get_settings

logger = logging.getLogger("mix_reader.migrate")

# migrations 目录位置：<repo>/migrations。代码位于 <repo>/app/core/migrate.py。
_BASE_DIR = Path(__file__).resolve().parent.parent.parent
_MIGRATIONS_DIR = _BASE_DIR / "migrations"


def _sync_url() -> str:
    """把 async driver 转成 Alembic 用的同步 driver（env.py 做了同样的事）。"""
    url = get_settings().database_url
    return (
        url.replace("sqlite+aiosqlite", "sqlite")
        .replace("postgresql+asyncpg", "postgresql")
    )


def run_migrations() -> None:
    """升级数据库 schema 到 latest head。失败则抛出，让启动中止以便排查。"""
    if not _MIGRATIONS_DIR.exists():
        logger.warning("migrations dir not found, skip: %s", _MIGRATIONS_DIR)
        return
    cfg = Config()
    cfg.set_main_option("script_location", str(_MIGRATIONS_DIR))
    cfg.set_main_option("sqlalchemy.url", _sync_url())
    # 禁止 fileConfig（无需 alembic.ini 的日志配置，且避免依赖 alembic.ini 的
    # 硬编码相对路径，容器/本机均可运行）。
    cfg.attributes["configure_logger"] = False
    command.upgrade(cfg, "head")
    logger.info("database migrated to head")