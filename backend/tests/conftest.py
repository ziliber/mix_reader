"""测试共享 conftest：把 app 数据库指向一次性临时 SQLite，避免测试间/历史残留污染。

必须先于任何 `app.core.db`/`app.main` import 设置 `DATABASE_URL`，因为 db.py 在模块
import 时固化 engine；pytest 保证 conftest 先于测试模块加载，因此这里在最顶层设置。
"""
from __future__ import annotations

import os
import tempfile

# 覆盖缺省数据库，隔离所有测试写操作（SQLite：临时文件 + WAL 关闭避免锁竞争）。
_TEST_DB_DIR = tempfile.mkdtemp(prefix="mixreader-test-")
_db_path = os.path.join(_TEST_DB_DIR, "test.db").replace(os.sep, "/")
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{_db_path}"

# 初始建表（迁移只针对 data/mix_reader.db；测试走 create_all 快速建表）。
import asyncio  # noqa: E402,I001

from sqlalchemy.ext.asyncio import AsyncEngine  # noqa: E402

from app.models import ai, copy, file, library, organization, task  # noqa: E402,F401
from app.models.base import Base  # noqa: E402

import app.core.db as _db  # noqa: E402  (必须后于环境变量设置)

_engine: AsyncEngine = _db.engine


def _create_all() -> None:
    async def _run() -> None:
        async with _engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)

    asyncio.run(_run())


_create_all()