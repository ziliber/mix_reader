"""轻量后台任务执行器（M5）：租约 + 协作式暂停/取消 + 崩溃恢复 + 进度实时刷写。

设计要点：
- SQLite 默认单 worker（应用内一条 worker_loop）；PG 可用 FOR UPDATE SKIP LOCKED。
- 每个 running 任务持有 lease_owner/lease_expires_at；监控协程定期续租并把进度写库。
- 用户 pause/cancel 通过 DB 标志位协作式中断（取消 handler 的 asyncio.Task）。
- 停机或进程崩溃留下的过期 running 任务由回收器重置为 queued，实现「可恢复」。
- 时间统一用 naive UTC：SQLite 的 DateTime(timezone=True) 会剥离 tzinfo，否则租约比较失效。
"""
from __future__ import annotations

import asyncio
import contextlib
import os
import socket
import uuid
from collections.abc import Callable, Coroutine
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import structlog
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import SessionLocal
from app.models.task import Task

logger = structlog.get_logger()

WORKER_ID = f"{socket.gethostname()}-{os.getpid()}"
LEASE_SECONDS = 30
MONITOR_INTERVAL = 0.3


def _utcnow() -> datetime:
    """naive UTC，与 SQLite 读回的 datetime 保持可比。"""
    return datetime.now(UTC).replace(tzinfo=None)


@dataclass
class TaskControl:
    """handler 与监控协程之间的共享状态（纯内存，避免并发 session 冲突）。"""

    progress: float = 0.0
    stage: str = ""
    reason: str | None = None  # 'pause' | 'cancel' | None（None 表示应用停机）

    def progress_cb(self, current: int, total: int) -> None:
        self.progress = round(current / max(total, 1) * 100, 1)
        self.stage = f"处理 {current}/{total}"


async def _recover_stale_leases(session: AsyncSession) -> int:
    """把租约过期的 running 任务重置为 queued（worker 崩溃后自动恢复）。

    已请求取消但 worker 已崩溃的任务直接落终态 cancelled，避免重启后又被重新执行。
    """
    now = _utcnow()
    await session.execute(
        update(Task)
        .where(
            Task.status == "running",
            Task.lease_expires_at < now,
            Task.cancel_requested.is_(True),
        )
        .values(
            status="cancelled", stage="已取消", finished_at=now,
            lease_owner=None, lease_expires_at=None,
        )
    )
    result = await session.execute(
        update(Task)
        .where(Task.status == "running", Task.lease_expires_at < now)
        .values(
            status="queued", lease_owner=None, lease_expires_at=None,
            stage="等待重新领取", pause_requested=False, cancel_requested=False,
        )
    )
    await session.commit()
    return result.rowcount or 0


async def _claim_next(session: AsyncSession) -> Task | None:
    result = await session.execute(
        select(Task).where(Task.status == "queued").order_by(Task.created_at).limit(1)
    )
    task = result.scalars().first()
    if task is None:
        return None
    task.status = "running"
    task.started_at = _utcnow()
    task.finished_at = None
    task.error = None
    task.attempt += 1
    task.lease_owner = WORKER_ID
    task.lease_expires_at = _utcnow() + timedelta(seconds=LEASE_SECONDS)
    task.stage = "启动中"
    task.pause_requested = False
    task.cancel_requested = False
    await session.commit()
    return task


async def _monitor(task_id: uuid.UUID, control: TaskControl, handler: asyncio.Task) -> None:
    """定期：读取控制标志、续租、把内存进度刷写进 DB（供 SSE/前端实时展示）。"""
    while not handler.done():
        await asyncio.sleep(MONITOR_INTERVAL)
        if handler.done():
            break
        try:
            async with SessionLocal() as session:
                t = await session.get(Task, task_id)
                if t is None or t.status != "running":
                    return
                t.progress = control.progress
                t.stage = control.stage
                t.lease_expires_at = _utcnow() + timedelta(seconds=LEASE_SECONDS)
                if t.cancel_requested and control.reason is None:
                    control.reason = "cancel"
                elif t.pause_requested and control.reason is None:
                    control.reason = "pause"
                await session.commit()
            if control.reason is not None:
                handler.cancel()
                return
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # SQLite 偶发锁，下轮重试即可
            logger.warning("monitor_retry", task_id=str(task_id), error=str(exc))
            await asyncio.sleep(MONITOR_INTERVAL)


async def _run_scan(task: Task, session: AsyncSession, control: TaskControl) -> dict:
    from app.models.library import Library
    from app.services.scanner import scan_library

    library_id = uuid.UUID(task.payload["library_id"])
    lib = await session.get(Library, library_id)
    if lib is None:
        raise ValueError("Library not found")
    return await scan_library(session, lib, progress_cb=control.progress_cb)


async def _run_index(task: Task, session: AsyncSession, control: TaskControl) -> dict:
    """建立向量索引任务。"""
    from app.services.index import build_index

    library_id = uuid.UUID(task.payload["library_id"])
    return await build_index(session, library_id, progress_cb=control.progress_cb)


async def _run_enhance(task: Task, session: AsyncSession, control: TaskControl) -> dict:
    """AI 批量打标/描述/大纲任务。"""
    from app.services.enhance import enhance_batch

    payload = task.payload
    return await enhance_batch(
        session,
        uuid.UUID(payload["library_id"]),
        payload["kind"],
        file_ids=[uuid.UUID(f) for f in payload.get("file_ids") or []],
        chat_config_id=uuid.UUID(payload["config_id"]) if payload.get("config_id") else None,
        progress_cb=control.progress_cb,
    )


async def _run_convert(task: Task, session: AsyncSession, control: TaskControl) -> dict:
    """单个文件格式转换任务。"""
    from app.services import convert as convert_svc

    return await convert_svc.convert_file(
        session,
        uuid.UUID(task.payload["file_id"]),
        preset=task.payload.get("preset"),
        to_ext=task.payload.get("to_ext"),
        progress_cb=control.progress_cb,
    )


TASK_HANDLERS: dict[str, Callable[[Task, AsyncSession, TaskControl], Coroutine]] = {
    "scan_library": _run_scan,
    "index_library": _run_index,
    "enhance_library": _run_enhance,
    "convert_file": _run_convert,
}


async def _execute(task: Task, control: TaskControl) -> None:
    """执行单个任务：独立 session 跑 handler，监控协程并行刷进度。"""
    handler_fn = TASK_HANDLERS.get(task.type)
    if handler_fn is None:
        raise ValueError(f"Unknown task type: {task.type}")

    async def run() -> None:
        async with SessionLocal() as session:
            await handler_fn(task, session, control)

    handler = asyncio.create_task(run())
    monitor = asyncio.create_task(_monitor(task.id, control, handler))
    try:
        await handler
        control.progress = 100.0
        control.stage = "完成"
        await _finish(task, "succeeded", control=control)
    except asyncio.CancelledError:
        if control.reason == "cancel":
            control.stage = "已取消"
            await _finish(task, "cancelled", control=control)
        elif control.reason == "pause":
            control.stage = "已暂停"
            await _finish(task, "paused", control=control)
        else:
            # 应用停机：保持可恢复，回收器/下次启动会重新入队。
            control.stage = "等待重新领取"
            await _finish(task, "queued", control=control)
            raise
    except Exception as exc:
        logger.error("task_failed", task_id=str(task.id), type=task.type, error=str(exc))
        control.stage = "失败"
        status = "queued" if task.attempt < task.max_attempts else "failed"
        await _finish(task, status, control=control, error=str(exc))
    finally:
        monitor.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await monitor


async def _finish(
    task: Task,
    status: str,
    *,
    control: TaskControl | None = None,
    error: str | None = None,
    reset_lease: bool = False,
) -> None:
    async with SessionLocal() as session:
        t = await session.get(Task, task.id)
        if t is None:
            return
        t.status = status
        if control is not None:
            t.progress = control.progress
            t.stage = control.stage
        t.error = error if error else (
            None if status in ("succeeded", "cancelled", "paused") else t.error
        )
        t.finished_at = _utcnow()
        # 所有终态/重排队都释放租约，保证其他 worker 可回收。
        t.lease_owner = None if (reset_lease or status != "running") else t.lease_owner
        t.lease_expires_at = None
        await session.commit()


async def worker_loop(stop: asyncio.Event) -> None:
    while not stop.is_set():
        task: Task | None = None
        async with SessionLocal() as session:
            recovered = await _recover_stale_leases(session)
            if recovered:
                logger.info("recovered_stale_tasks", count=recovered)
            task = await _claim_next(session)
        if task is None:
            await asyncio.sleep(0.5)
            continue
        control = TaskControl()
        try:
            await _execute(task, control)
        except asyncio.CancelledError:
            break
