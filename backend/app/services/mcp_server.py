"""MCP Server：只读检索 + 仅新建副本/写元数据的受限工具集。

安全边界（规划 §9.1）：
- 工具严格限定为「只读」与「仅新建副本 / 只写副本或文件元数据」；
- 明确不提供：delete / move / overwrite / rename 原文件、修改原文件内容、执行任意命令；
- 所有写工具在审计日志中记录 (tool, params, ts)。

接入方式：
  返回的 app = mcp.streamable_http_app(streamable_http_path="")
  由 main.py 用 app.mount('/api/mcp', mcp_app) 挂载到 FastAPI。
"""
from __future__ import annotations

import json
import time
import uuid

import structlog
from sqlalchemy import select

from app.core.db import SessionLocal
from app.models.copy import Copy
from app.models.file import File
from app.models.organization import Tag, Tagging
from app.models.task import Task
from app.repositories import copy_repo, file_repo
from app.services import rag

logger = structlog.get_logger()

try:  # pragma: no cover - mcp 导入失败时优雅降级
    from mcp.server.mcpserver import MCPServer
except Exception:  # noqa: BLE001
    MCPServer = None  # type: ignore

# 允许操作的目标类型
_ALLOWED_TARGET = {"file", "copy"}


def _need_mcp():
    if MCPServer is None:  # pragma: no cover
        raise RuntimeError("mcp SDK 未安装")


def _audit(tool: str, params: dict) -> None:
    """写工具审计：记入结构化日志（tool, params, timestamp）。"""
    logger.info("mcp_write_audit", tool=tool, params=params, ts=time.time())


def _file_out(f: File, copy_count: int | None = None) -> dict:
    return {
        "id": str(f.id),
        "library_id": str(f.library_id),
        "name": f.name,
        "path": f.path,
        "media_type": f.media_type,
        "size": f.size,
        "description": f.description,
        "favorite": f.favorite,
        "simplify": f.simplify,
        "copy_count": copy_count,
    }


def _copy_out(c: Copy) -> dict:
    return {
        "id": str(c.id),
        "source_type": c.source_type,
        "source_id": str(c.source_id),
        "root_file_id": str(c.root_file_id or ""),
        "kind": c.kind,
        "title": c.title,
        "description": c.description,
        "favorite": c.favorite,
        "artifact_path": c.artifact_path,
    }


def build_mcp() -> object:
    """构造并注册全部工具的 MCPServer 实例。"""
    _need_mcp()
    mcp = MCPServer("mix-reader")

    # ---------------- 只读工具 ----------------

    @mcp.tool()
    async def search_novels(
        keyword: str = "",
        tag: str = "",
        library_id: str = "",
        media_type: str = "",
        favorite: bool | None = None,
        limit: int = 20,
    ) -> str:
        """按关键字/标签/类型检索阅读库中的文件（只读）。"""
        async with SessionLocal() as session:
            rows, total = await file_repo.list_files(
                session,
                library_id=uuid.UUID(library_id) if library_id else None,
                media_type=media_type or None,
                keyword=keyword or None,
                tag=tag or None,
                favorite=favorite,
                include_missing=False,
                sort="name",
                order="asc",
                limit=max(1, min(limit, 100)),
                offset=0,
            )
        items = [_file_out(f, cc) for f, cc in rows]
        return json.dumps({"total": total, "items": items}, ensure_ascii=False)

    @mcp.tool()
    async def find_by_tag(tag: str, limit: int = 50) -> str:
        """按标签名检索文件（只读）。"""
        return await search_novels(tag=tag, limit=limit)

    @mcp.tool()
    async def get_file(file_id: str) -> str:
        """按 ID 获取单个文件信息（只读）。"""
        async with SessionLocal() as session:
            got = await file_repo.get_with_copy_count(session, uuid.UUID(file_id))
        if got is None:
            return json.dumps({"error": "file not found"})
        f, cc = got
        return json.dumps(_file_out(f, cc), ensure_ascii=False)

    @mcp.tool()
    async def list_copies(
        root_file_id: str = "", kind: str = "", favorite: bool | None = None, limit: int = 50
    ) -> str:
        """列出副本（只读）。"""
        async with SessionLocal() as session:
            rows, total = await copy_repo.list_copies(
                session,
                root_file_id=uuid.UUID(root_file_id) if root_file_id else None,
                kind=kind or None,
                favorite=favorite,
                include_orphaned=False,
                limit=max(1, min(limit, 100)),
                offset=0,
            )
        items = [_copy_out(c) for c, _ in rows]
        return json.dumps({"total": total, "items": items}, ensure_ascii=False)

    @mcp.tool()
    async def search_vector(query: str, library_id: str = "", top_k: int = 5) -> str:
        """向量检索小说片段（只读；需先建索引）。"""
        async with SessionLocal() as session:
            hits = await rag.search_library(
                session,
                uuid.UUID(library_id) if library_id else None,
                query,
                top_k=max(1, min(top_k, 20)),
            )
        return json.dumps(hits, ensure_ascii=False)

    @mcp.tool()
    async def task_status(task_id: str) -> str:
        """查询后台任务状态（只读）。"""
        async with SessionLocal() as session:
            t = await session.get(Task, uuid.UUID(task_id))
        if t is None:
            return json.dumps({"error": "task not found"})
        return json.dumps(
            {
                "id": str(t.id),
                "type": t.type,
                "status": t.status,
                "progress": t.progress,
                "stage": t.stage,
                "error": t.error,
            },
            ensure_ascii=False,
        )

    # ---------------- 写工具（仅新建副本 / 只写元数据） ----------------

    @mcp.tool()
    async def create_excerpt_copy(
        file_id: str, text: str = "", title: str = "选段副本", description: str = ""
    ) -> str:
        """为小说文件创建选段副本（仅新建副本，改动不落回原文件）。"""
        _audit("create_excerpt_copy", {"file_id": file_id, "title": title})
        async with SessionLocal() as session:
            c = Copy(
                source_type="file",
                source_id=uuid.UUID(file_id),
                root_file_id=uuid.UUID(file_id),
                kind="novel_excerpt",
                title=title,
                description=description or None,
                params={"text": text} if text else {},
            )
            session.add(c)
            await session.commit()
            await session.refresh(c)
            return json.dumps(_copy_out(c), ensure_ascii=False)

    @mcp.tool()
    async def create_edit_copy(
        file_id: str, title: str = "编辑副本", description: str = "", to: str = "md"
    ) -> str:
        """为小说文件创建格式编辑副本（仅新建副本）。"""
        _audit("create_edit_copy", {"file_id": file_id, "to": to, "title": title})
        async with SessionLocal() as session:
            c = Copy(
                source_type="file",
                source_id=uuid.UUID(file_id),
                root_file_id=uuid.UUID(file_id),
                kind="novel_format",
                title=title,
                description=description or None,
                params={"to": to},
            )
            session.add(c)
            await session.commit()
            await session.refresh(c)
            return json.dumps(_copy_out(c), ensure_ascii=False)

    @mcp.tool()
    async def create_convert_copy(
        file_id: str, preset: str = "h265", title: str = "转码副本", description: str = ""
    ) -> str:
        """为媒体文件创建转码副本并触发后台转换（仅新建副本）。"""
        _audit("create_convert_copy", {"file_id": file_id, "preset": preset})
        # 触发后台转换任务，产出 format_convert 副本并关联 artifact_path
        from app.services.convert import convert_file

        async with SessionLocal() as session:
            result = await convert_file(
                session, uuid.UUID(file_id), preset=preset, progress_cb=None
            )
        return json.dumps(result, ensure_ascii=False)

    @mcp.tool()
    async def describe_file(file_id: str, description: str) -> str:
        """为文件写入描述/剧情大纲（只写文件元数据）。"""
        _audit("describe_file", {"file_id": file_id})
        async with SessionLocal() as session:
            f = await session.get(File, uuid.UUID(file_id))
            if f is None:
                return json.dumps({"error": "file not found"})
            f.description = description
            await session.commit()
            return json.dumps({"file_id": str(f.id), "description": f.description})

    @mcp.tool()
    async def tag_copy(target_type: str, target_id: str, tag_name: str) -> str:
        """为文件或副本打标签（只写标签关联元数据）。"""
        _audit("tag_copy", {"target_type": target_type, "target_id": target_id, "tag": tag_name})
        if target_type not in _ALLOWED_TARGET:
            return json.dumps({"error": "target_type 仅支持 file/copy"})
        async with SessionLocal() as session:
            # 找或建标签
            tag = (
                await session.execute(select(Tag).where(Tag.name == tag_name))
            ).scalars().first()
            if tag is None:
                tag = Tag(name=tag_name)
                session.add(tag)
                await session.commit()
                await session.refresh(tag)
            # 唯一关联
            exist = (
                await session.execute(
                    select(Tagging).where(
                        Tagging.tag_id == tag.id,
                        Tagging.target_type == target_type,
                        Tagging.target_id == uuid.UUID(target_id),
                    )
                )
            ).scalars().first()
            if exist is None:
                session.add(
                    Tagging(
                        tag_id=tag.id, target_type=target_type,
                        target_id=uuid.UUID(target_id),
                    )
                )
                await session.commit()
            return json.dumps(
                {"tagged": True, "tag": tag_name, "target_type": target_type,
                 "target_id": target_id}
            )

    return mcp


_ALLOWED_HOSTS = {"localhost", "127.0.0.1", "::1"}


def create_mcp(host: str = ""):
    """构造 MCP server 与可挂载 Starlette app，返回 (mcp, starlette_app)。

    host：允许的主机白名单（规划 §9.1，非白名单返回 421）。空字符串时仅放行
    localhost/127.0.0.1/::1（MCP SDK 默认行为）。
    """
    mcp = build_mcp()
    kwargs = dict(
        streamable_http_path="/",
        json_response=False,
        stateless_http=False,
    )
    if host:
        from mcp.server.transport_security import TransportSecuritySettings

        kwargs["transport_security"] = TransportSecuritySettings(
            allowed_hosts=_ALLOWED_HOSTS | {host},
            allowed_origins=[],
        )
    app = mcp.streamable_http_app(**kwargs)
    return mcp, app


def mcp_starlette_app():
    """兼顾兼容：仅返回 Starlette app（main.py 需自行进入 session_manager.run）。"""
    _, app = create_mcp()
    return app