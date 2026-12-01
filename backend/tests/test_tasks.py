import asyncio
import contextlib
import uuid

from httpx import ASGITransport, AsyncClient
from sqlalchemy import update

from app.core.db import SessionLocal
from app.main import app
from app.models.task import Task
from app.workers import runner


async def _slow_handler(task, session, control):
    total = 6
    for i in range(1, total + 1):
        control.progress_cb(i, total)
        await asyncio.sleep(0.1)


async def _always_fail(task, session, control):
    control.stage = "开始"
    raise RuntimeError("boom")


runner.TASK_HANDLERS.setdefault("test_slow", _slow_handler)
runner.TASK_HANDLERS.setdefault("test_fail", _always_fail)


async def _exec_one(task_id):
    """领取并执行指定的任务 id 到收敛终态（不依赖常驻 worker）。
    传 task_id 而非"第一个 queued"，避免被其它测试（如 /sync 生成的 scan_library
    任务）误领而相互污染。"""
    async with SessionLocal() as session:
        task = await session.get(Task, task_id)
        if task is None or task.status != "queued":
            return None
        task.status = "running"
        task.started_at = runner._utcnow()
        task.attempt += 1
        task.lease_owner = runner.WORKER_ID
        task.stage = "启动中"
        await session.commit()
    control = runner.TaskControl()
    with contextlib.suppress(asyncio.CancelledError):
        await runner._execute(task, control)
    return task.id


async def _status(tid):
    async with SessionLocal() as session:
        t = await session.get(Task, uuid.UUID(str(tid)) if isinstance(tid, str) else tid)
        return t


async def _wait_status(tid, want, timeout=5.0):
    async def loop():
        while True:
            t = await _status(tid)
            if t.status == want:
                return t
            await asyncio.sleep(0.05)

    return await asyncio.wait_for(loop(), timeout)


async def test_task_lifecycle_and_progress():
    async with SessionLocal() as session:
        t = Task(type="test_slow", payload={})
        session.add(t)
        await session.commit()
        tid = t.id

    await _exec_one(tid)
    await _wait_status(tid, "succeeded")
    t = await _status(tid)
    assert t.status == "succeeded"
    assert t.progress == 100.0
    assert t.stage == "完成"
    assert t.finished_at is not None
    assert t.lease_owner is None


async def test_task_retry_on_failure():
    async with SessionLocal() as session:
        t = Task(type="test_fail", payload={}, max_attempts=3)
        session.add(t)
        await session.commit()
        tid = t.id

    await _exec_one(tid)
    t = await _wait_status(tid, "queued")
    assert t.attempt == 1
    assert "boom" in (t.error or "")


async def _run_background(tid, control=None):
    """在后台 asyncio 任务里跑 _execute（内含 handler + monitor），
    用于 pause/cancel 的协作式中断；避免用常驻 worker_loop 误领其它测试任务。"""
    control = control or runner.TaskControl()
    t = await _status(tid)
    async with SessionLocal() as session:
        await session.execute(
            update(Task).where(Task.id == t.id).values(status="running")
        )
        await session.commit()
    return asyncio.create_task(runner._execute(t, control))


async def test_task_pause_cancel_resume():
    async with SessionLocal() as session:
        t = Task(type="test_slow", payload={})
        session.add(t)
        await session.commit()
        tid = t.id

    # 后台执行（handler+monitor），不再依赖常驻 worker
    exec_task = asyncio.create_task(_run_background(tid))
    try:
        await _wait_status(tid, "running", timeout=3.0)

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
            r = await c.post(f"/api/tasks/{tid}/pause")
            assert r.status_code == 200, r.text
            assert r.json()["status"] == "pausing"

            await _wait_status(tid, "paused", timeout=3.0)

            r = await c.post(f"/api/tasks/{tid}/resume")
            assert r.status_code == 200
            assert r.json()["status"] == "queued"

            # resume 后再次领取为 running
            exec_task2 = asyncio.create_task(_run_background(tid))
            await _wait_status(tid, "running", timeout=3.0)

            r = await c.post(f"/api/tasks/{tid}/cancel")
            assert r.status_code == 200
            assert r.json()["status"] == "cancelling"

            await _wait_status(tid, "cancelled", timeout=3.0)
            await exec_task2
    finally:
        exec_task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await exec_task


async def test_task_api_validation_and_404():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        r = await c.post("/api/tasks", json={"type": "nope"})
        assert r.status_code == 400
        assert r.json()["code"] == "bad_request"

        r = await c.get(f"/api/tasks/{uuid.uuid4()}")
        assert r.status_code == 404


async def test_task_snapshot_source():
    """SSE 推送的数据源：验证 /stream 使用的 _task_snapshot() 能把任务稳定序列化输出。

    （流式集成在当前 Windows + ASGITransport 环境下无法消费流式响应，故转为本单测
    覆盖 SSE 数据源，真实运行时由 uvicorn + 前端 EventSource 覆盖。）
    """
    import json

    from app.api.tasks import _task_snapshot

    # 先创建一个任务，确认快照包含它
    async with SessionLocal() as session:
        t = Task(type="test_slow", payload={"k": "v"})
        session.add(t)
        await session.commit()
        tid = str(t.id)

    snap = await _task_snapshot()
    assert isinstance(snap, dict)
    assert isinstance(snap.get("tasks"), list)
    assert any(x["id"] == tid and x["type"] == "test_slow" for x in snap["tasks"])
    # commit 后任务处于 queued
    t2 = await _status(tid)
    assert t2.status == "queued"
    # 快照可直接 JSON 序列化（与 gen() 中一致），不报错即可
    assert json.dumps(snap)