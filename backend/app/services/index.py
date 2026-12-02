"""索引构建服务：读取文本 -> 切分 -> 批量 embedding -> upsert LanceDB。

以进度回调报告进度，协作式支持任务中心暂停/取消。
"""
from __future__ import annotations

import asyncio
import uuid

import structlog
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import BadRequestError
from app.models.ai import AIConfig, IndexConfig
from app.models.copy import Copy
from app.models.file import File
from app.models.library import Library
from app.repositories import ai_repo
from app.services import vector_store
from app.services.ai_client import build_client
from app.services.chunking import split_text
from app.services.content import load_text_content

logger = structlog.get_logger()


def _title(rel_path: str) -> str:
    return rel_path.rsplit("/", 1)[-1]


async def _collect_units(session: AsyncSession, lib: Library, ic: IndexConfig) -> list[dict]:
    """收集要索引的单元：{kind, id, title, text}。scope 可限定文件/副本。"""
    units: list[dict] = []
    scope_files = set(ic.scope.get("files") or [])
    scope_copies = set(ic.scope.get("copies") or [])
    include_all = not scope_files and not scope_copies

    if include_all or scope_files:
        rows = (
            await session.execute(
                select(File).where(File.library_id == lib.id, File.missing.is_(False))
            )
        ).scalars().all()
        for f in rows:
            if include_all or str(f.id) in scope_files:
                try:
                    text_content = load_text_content(lib, f, simplify=True)
                    text = "\n".join(text_content.paragraphs)
                except Exception as exc:  # 个别文件读取失败不阻断整批
                    logger.warning("index_skip_file", file=f.path, error=str(exc))
                    continue
                units.append({"kind": "file", "id": f.id, "title": f.name, "text": text})

    if include_all or scope_copies:
        # 副本按 root_file 归属库过滤，避免跨库串数据
        lib_file_ids = {
            str(fid)
            for fid in (
                await session.execute(
                    select(File.id).where(File.library_id == lib.id)
                )
            ).scalars().all()
        }
        rows = (
            await session.execute(
                select(Copy).where(
                    Copy.orphaned.is_(False),
                    Copy.kind.in_(("text_excerpt", "text_format")),
                )
            )
        ).scalars().all()
        for c in rows:
            if str(c.root_file_id) not in lib_file_ids:
                continue
            if include_all or str(c.id) in scope_copies:
                text = c.params.get("text") or ""
                if text:
                    units.append({"kind": "copy", "id": c.id, "title": c.title, "text": text})

    return units


async def _embed_batch(
    ai: AIConfig,
    items: list[str],
    progress_cb,
    done: int,
    total: int,
) -> list[list[float]]:
    """对一批文本做 embedding，返回向量列表。"""
    client = build_client(ai)
    # 拼接批量调用：多次请求（未来可并行）
    vectors: list[list[float]] = []
    for text in items:
        resp = await client.embeddings.create(model=ai.model, input=text)
        vectors.append(resp.data[0].embedding)
        done += 1
        progress_cb(done, total)
        await asyncio.sleep(0)  # 让出控制权，任务中心可暂停/取消
    return vectors


async def build_index(
    session: AsyncSession,
    library_id: uuid.UUID,
    progress_cb=None,
    pause_event: asyncio.Event | None = None,
) -> dict:
    """构建某库的向量索引。返回统计。"""
    lib = await session.get(Library, library_id)
    if lib is None:
        raise BadRequestError("Library not found")

    ic = await ai_repo.index_config_get(session, library_id)
    if ic is None:
        raise BadRequestError("该阅读库尚未配置索引")
    ai = await session.get(AIConfig, ic.embedding_config_id)
    if ai is None:
        raise BadRequestError("未配置 embedding 模型")

    units = await _collect_units(session, lib, ic)
    if not units:
        return {"indexed": 0, "chunks": 0, "skipped": 0}

    all_chunks: list[dict] = []
    for unit in units:
        chunks = split_text(unit["text"], ic.chunk_size, ic.chunk_overlap)
        for ci, text in enumerate(chunks):
            all_chunks.append(
                {
                    "file_id": unit["id"] if unit["kind"] == "file" else None,
                    "copy_id": unit["id"] if unit["kind"] == "copy" else None,
                    "chunk_index": ci,
                    "title": unit["title"],
                    "text": text,
                }
            )

    total = len(all_chunks)
    # 分批 embedding + upsert
    batch_size = ic.batch_size
    done = 0
    vectors_buffer: list[dict] = []
    for i in range(0, total, batch_size):
        batch_chunks = all_chunks[i : i + batch_size]
        texts = [c["text"] for c in batch_chunks]
        vecs = await _embed_batch(ai, texts, progress_cb or (lambda *_: None), done, total)
        for chunk, vec in zip(batch_chunks, vecs, strict=True):
            vectors_buffer.append({**chunk, "vector": vec})
        # 刷盘：每 4 批写一次 LanceDB
        if len(vectors_buffer) >= batch_size * 4 or i + batch_size >= total:
            vector_store.upsert_vectors(library_id, vectors_buffer)
            done += len(vectors_buffer)
            vectors_buffer = []
        if pause_event and pause_event.is_set():
            raise asyncio.CancelledError()

    return {"indexed": len(units), "chunks": total, "skipped": 0}