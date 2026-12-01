"""任务中心 API：进度查询、暂停/继续/重试/取消、SSE 推送、租约可恢复。

路由顺序注意：/stream 必须注册在 /{task_id} 之前，否则会被动态路径截获。
取消/暂停采用「协作式」：running 任务只置标志位，由 worker 的监控协程中断
handler 并写入最终状态；queued/paused 任务无 handler 在跑，可直接落终态。
"""
from __future__ import annotations

import asyncio
import json
import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import SessionLocal, get_db
from app.core.errors import BadRequestError, NotFoundError
from app.models.task import Task
from app.schemas.task import TaskActionOut, TaskCreate, TaskListOut, TaskOut

router = APIRouter(prefix="/tasks", tags=["tasks"])


async def _get(session: AsyncSession, task_id: uuid.UUID) -> Task:
    t = await session.get(Task, task_id)
    if t is None:
        raise NotFoundError("Task not found")
    return t


async def _task_snapshot(limit: int = 100) -> dict:
    """生成一次任务快照，供 SSE 与前端轮询复用（单独抽出便于测试）。"""
    async with SessionLocal() as session:
        rows = (
            await session.execute(
                select(Task).order_by(Task.created_at.desc()).limit(limit)
            )
        ).scalars().all()
    return {"tasks": [TaskOut.model_validate(t).model_dump(mode="json") for t in rows]}


@router.get("", response_model=TaskListOut)
async def list_tasks(
    status: str | None = None,
    type: str | None = None,
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
    session: AsyncSession = Depends(get_db),
):
    stmt = select(Task)
    count_stmt = select(func.count(Task.id))
    if status:
        stmt = stmt.where(Task.status == status)
        count_stmt = count_stmt.where(Task.status == status)
    if type:
        stmt = stmt.where(Task.type == type)
        count_stmt = count_stmt.where(Task.type == type)
    total = int((await session.execute(count_stmt)).scalar_one())
    rows = (
        await session.execute(stmt.order_by(Task.created_at.desc()).limit(limit).offset(offset))
    ).scalars().all()
    return TaskListOut(
        items=[TaskOut.model_validate(t) for t in rows],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.post("", response_model=TaskOut, status_code=201)
async def create_task(payload: TaskCreate, session: AsyncSession = Depends(get_db)):
    from app.workers.runner import TASK_HANDLERS

    if payload.type not in TASK_HANDLERS:
        raise BadRequestError(f"Unknown task type: {payload.type}")
    t = Task(type=payload.type, payload=payload.payload, max_attempts=payload.max_attempts)
    session.add(t)
    await session.commit()
    await session.refresh(t)
    return TaskOut.model_validate(t)


@router.get("/stream")
async def task_stream(request: Request):
    """SSE：每秒推送一次任务快照（进度/阶段/状态/错误），前端用 EventSource 订阅。"""

    async def gen():
        while True:
            if await request.is_disconnected():
                break
            payload = json.dumps(await _task_snapshot(), ensure_ascii=False)
            yield f"data: {payload}\n\n"
            await asyncio.sleep(1)

    return StreamingResponse(
        gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/{task_id}", response_model=TaskOut)
async def get_task(task_id: uuid.UUID, session: AsyncSession = Depends(get_db)):
    return TaskOut.model_validate(await _get(session, task_id))


async def _action(session: AsyncSession, task_id: uuid.UUID, action: str) -> TaskActionOut:
    t = await _get(session, task_id)
    if action == "pause":
        if t.status != "running":
            raise BadRequestError("Only running tasks can be paused")
        t.pause_requested = True
        status = "pausing"  # worker 监控协程接管后落为 paused
    elif action == "cancel":
        if t.status in ("succeeded", "failed", "cancelled"):
            raise BadRequestError("Task already finished")
        t.cancel_requested = True
        if t.status == "running":
            status = "cancelling"  # 协作式中断，最终状态由 worker 写入
        else:
            t.status = "cancelled"
            t.stage = "已取消"
            t.finished_at = datetime.now(UTC).replace(tzinfo=None)
            t.lease_owner = None
            t.lease_expires_at = None
            status = "cancelled"
    elif action == "resume":
        if t.status != "paused":
            raise BadRequestError("Only paused tasks can be resumed")
        t.status = "queued"
        t.pause_requested = False
        t.cancel_requested = False
        t.stage = "等待继续"
        t.finished_at = None
        t.lease_owner = None
        t.lease_expires_at = None
        status = "queued"
    elif action == "retry":
        if t.status not in ("failed", "cancelled"):
            raise BadRequestError("Only failed/cancelled tasks can be retried")
        t.status = "queued"
        t.attempt = 0
        t.progress = 0.0
        t.error = None
        t.cancel_requested = False
        t.pause_requested = False
        t.stage = "等待重试"
        t.finished_at = None
        t.lease_owner = None
        t.lease_expires_at = None
        status = "queued"
    else:
        raise BadRequestError(f"Unknown action: {action}")
    await session.commit()
    return TaskActionOut(id=t.id, status=status, action=action)


@router.post("/{task_id}/pause", response_model=TaskActionOut)
async def pause_task(task_id: uuid.UUID, session: AsyncSession = Depends(get_db)):
    return await _action(session, task_id, "pause")


@router.post("/{task_id}/cancel", response_model=TaskActionOut)
async def cancel_task(task_id: uuid.UUID, session: AsyncSession = Depends(get_db)):
    return await _action(session, task_id, "cancel")


@router.post("/{task_id}/resume", response_model=TaskActionOut)
async def resume_task(task_id: uuid.UUID, session: AsyncSession = Depends(get_db)):
    return await _action(session, task_id, "resume")


@router.post("/{task_id}/retry", response_model=TaskActionOut)
async def retry_task(task_id: uuid.UUID, session: AsyncSession = Depends(get_db)):
    return await _action(session, task_id, "retry")
