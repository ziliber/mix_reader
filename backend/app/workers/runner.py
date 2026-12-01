"""轻量后台任务执行器：从 task 表领取并分发执行，更新进度/错误/重试。"""

import asyncio
import uuid
from collections.abc import Callable, Coroutine
from datetime import UTC, datetime

import structlog
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import SessionLocal
from app.models.task import Task

logger = structlog.get_logger()


async def _next_queued(session: AsyncSession) -> Task | None:
    result = await session.execute(
        select(Task).where(Task.status == "queued").order_by(Task.created_at).limit(1)
    )
    return result.scalars().first()


async def _run_scan(task: Task, session: AsyncSession) -> dict:
    from app.models.library import Library
    from app.services.scanner import scan_library

    library_id = uuid.UUID(task.payload["library_id"])
    lib = await session.get(Library, library_id)
    if lib is None:
        raise ValueError("Library not found")

    def cb(current: int, total: int) -> None:
        task.progress = round(current / total * 100, 1)
        task.stage = f"扫描 {current}/{total}"

    return await scan_library(session, lib, progress_cb=cb)


TASK_HANDLERS: dict[str, Callable[[Task, AsyncSession], Coroutine]] = {
    "scan_library": _run_scan,
}


async def _execute(task: Task, session: AsyncSession) -> None:
    handler = TASK_HANDLERS.get(task.type)
    try:
        if handler is None:
            raise ValueError(f"Unknown task type: {task.type}")
        await handler(task, session)
        task.status = "succeeded"
        task.progress = 100.0
        task.stage = "完成"
        task.finished_at = datetime.now(UTC)
    except asyncio.CancelledError:
        raise
    except Exception as exc:
        logger.error("task_failed", task_id=str(task.id), type=task.type, error=str(exc))
        task.error = str(exc)
        task.finished_at = datetime.now(UTC)
        if task.attempt < task.max_attempts:
            task.status = "queued"
        else:
            task.status = "failed"


async def worker_loop(stop: asyncio.Event) -> None:
    """轮询领取 queued 任务并执行；SQLite 下默认单 worker，避免并发写冲突。"""
    while not stop.is_set():
        task: Task | None = None
        async with SessionLocal() as session:
            task = await _next_queued(session)
            if task is not None:
                task.status = "running"
                task.started_at = datetime.now(UTC)
                task.attempt += 1
                await session.commit()
                await _execute(task, session)
                await session.commit()
        if task is None:
            await asyncio.sleep(0.5)
