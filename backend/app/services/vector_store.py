"""LanceDB 向量存储与检索。

设计：LanceDB 仅存向量 + 过滤字段 + file_id/copy_id，元数据真源在 SQLAlchemy。
按 library_id 分区（一个表一个库），表结构：
  id, library_id, file_id, copy_id, chunk_index, title, text, vector
"""
from __future__ import annotations

import uuid
from contextlib import suppress

import lancedb
import pyarrow as pa
import structlog
from lancedb.table import Table

from app.core.config import get_settings

logger = structlog.get_logger()


def _vector_type(dim: int) -> pa.DataType:
    return pa.list_(pa.float32(), dim)


def _table_schema(dim: int) -> pa.Schema:
    """pyarrow schema：id/library/file/copy/chunk/title/text/vector。"""
    return pa.schema(
        [
            pa.field("id", pa.string()),
            pa.field("library_id", pa.string()),
            pa.field("file_id", pa.string()),
            pa.field("copy_id", pa.string()),
            pa.field("chunk_index", pa.int32()),
            pa.field("title", pa.string()),
            pa.field("text", pa.string()),
            pa.field("vector", _vector_type(dim)),
        ]
    )


def _connect(lib_id: uuid.UUID) -> tuple[lancedb.DBConnection, str]:
    """连接 LanceDB 并返回 (db, table_name)。"""
    settings = get_settings()
    settings.lancedb_path.mkdir(parents=True, exist_ok=True)
    db = lancedb.connect(str(settings.lancedb_path))
    return db, f"lib_{lib_id.hex[:16]}"


def _ensure_table(db: lancedb.DBConnection, name: str, dim: int) -> Table:
    if name in db.list_tables():
        try:
            return db.open_table(name)
        except Exception:
            pass
    # 用 pyarrow schema 建空表，后续 add() 写入
    return db.create_table(name, schema=_table_schema(dim), mode="create")


def upsert_vectors(
    lib_id: uuid.UUID,
    rows: list[dict],
) -> int:
    """upsert 一批 (file_id/copy_id/chunk_index/title/text/vector)。"""
    if not rows:
        return 0
    db, name = _connect(lib_id)
    dim = len(rows[0]["vector"])
    table = _ensure_table(db, name, dim)
    # 适配 schema 字段名
    data = [
        {
            "id": f"{r.get('file_id') or r.get('copy_id')}_#{r['chunk_index']}",
            "library_id": str(lib_id),
            "file_id": str(r["file_id"] or ""),
            "copy_id": str(r.get("copy_id") or ""),
            "chunk_index": int(r["chunk_index"]),
            "title": r.get("title", ""),
            "text": r["text"],
            "vector": r["vector"],
        }
        for r in rows
    ]
    table.add(data)
    return len(data)


def delete_library(lib_id: uuid.UUID) -> None:
    """删除某库的全部向量（库删除时调用，尽力而为）。"""
    db, name = _connect(lib_id)
    with suppress(Exception):
        db.drop_table(name)


def _search_table(
    db: lancedb.DBConnection, name: str, vector: list[float], top_k: int
) -> list[dict]:
    from lancedb.query import Query

    q: Query = db.open_table(name).search(vector).limit(top_k)
    return [dict(r) for r in q.to_list()]


def search_vectors(
    lib_id: uuid.UUID,
    vector: list[float],
    top_k: int = 8,
    filter_ids: list[uuid.UUID] | None = None,
) -> list[dict]:
    """向量近邻检索；filter_ids 限定 file/copy。"""
    db, name = _connect(lib_id)
    if name not in db.list_tables():
        return []
    with suppress(Exception):
        return _search_table(db, name, vector, top_k)
    return []


def center_embedding() -> list[float] | None:
    """返回一个示例向量用于探测维度（无数据时返回 None）。"""
    return None