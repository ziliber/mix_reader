"""副本链解析：一切修改皆为副本（P1/P2）。

- 沿 source 链回溯到根 file，收集从根到叶的副本序列；
- 渲染参数 = 逐层深合并（子副本覆盖父副本），避免参数复制漂移；
- 环检测 + 深度上限，防止脏数据导致死循环；
- 按 kind 校验 params 的必需结构。
"""
from __future__ import annotations

import hashlib
import uuid
from copy import deepcopy
from dataclasses import dataclass, field

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import BadRequestError, NotFoundError
from app.models.copy import Copy
from app.models.file import File

MAX_CHAIN_DEPTH = 32


def deep_merge(base: dict, overlay: dict) -> dict:
    """递归合并：overlay 覆盖 base；嵌套 dict 递归，其余类型直接替换。"""
    out = deepcopy(base)
    for k, v in overlay.items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = deep_merge(out[k], v)
        else:
            out[k] = deepcopy(v)
    return out


def validate_params(kind: str, params: dict) -> None:
    """M3 覆盖的三类参数做结构校验；产物类（M7）仅做最小校验。"""
    if kind == "novel_excerpt":
        has_text = isinstance(params.get("text"), str) and params["text"] != ""
        has_offset = isinstance(params.get("start_offset"), int) and isinstance(
            params.get("end_offset"), int
        )
        if not (has_text or has_offset):
            raise BadRequestError(
                "novel_excerpt requires 'text' or (start_offset, end_offset)",
                {"kind": kind},
            )
    elif kind == "image_edit":
        keys = {"crop", "rotation", "zoom", "flip_h", "flip_v"}
        if not any(k in params for k in keys):
            raise BadRequestError(
                "image_edit requires at least one of crop/rotation/zoom/flip_*",
                {"kind": kind},
            )
    elif kind == "video_edit":
        keys = {"ab", "playback_rate", "crop", "muted"}
        if not any(k in params for k in keys):
            raise BadRequestError(
                "video_edit requires at least one of ab/playback_rate/crop/muted",
                {"kind": kind},
            )
    elif kind in ("novel_format", "format_convert") and not isinstance(
        params.get("to"), str
    ):
        raise BadRequestError("format params require 'to'", {"kind": kind})


def source_sha256(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


@dataclass
class ResolvedCopy:
    root_file: File | None
    root_file_id: uuid.UUID | None
    # 从根到叶（含自身）的副本序列，用于深合并与前端展示链。
    chain: list[Copy] = field(default_factory=list)
    resolved_params: dict = field(default_factory=dict)


async def _load_copy(session: AsyncSession, copy_id: uuid.UUID) -> Copy | None:
    return await session.get(Copy, copy_id)


async def resolve_chain(session: AsyncSession, copy: Copy) -> ResolvedCopy:
    """回溯 source 链；返回根 file、根 id、从根到叶的副本列表与合并参数。"""
    seen: set[uuid.UUID] = set()
    reversed_chain: list[Copy] = [copy]
    current = copy
    root_file_id: uuid.UUID | None = copy.root_file_id
    root_file: File | None = None

    for _ in range(MAX_CHAIN_DEPTH):
        if current.id in seen:
            raise BadRequestError("Cyclic copy chain detected", {"copy_id": str(current.id)})
        seen.add(current.id)

        if current.source_type == "file":
            root_file_id = current.source_id
            root_file = await session.get(File, current.source_id)
            break
        if current.source_type == "copy":
            parent = await _load_copy(session, current.source_id)
            if parent is None:
                # 父副本被删：链断裂，用冗余字段兜底。
                root_file_id = current.root_file_id
                if root_file_id is not None:
                    root_file = await session.get(File, root_file_id)
                break
            reversed_chain.append(parent)
            current = parent
            continue
        raise BadRequestError(f"Invalid source_type: {current.source_type}")
    else:
        raise BadRequestError("Copy chain too deep", {"copy_id": str(copy.id)})

    chain = list(reversed(reversed_chain))
    merged: dict = {}
    for node in chain:
        merged = deep_merge(merged, node.params or {})
    return ResolvedCopy(
        root_file=root_file,
        root_file_id=root_file_id,
        chain=chain,
        resolved_params=merged,
    )


async def compute_root_file_id(
    session: AsyncSession, source_type: str, source_id: uuid.UUID
) -> uuid.UUID:
    """创建副本时确定根 file id：源为 file 即自身；源为 copy 则解析其链。"""
    if source_type == "file":
        f = await session.get(File, source_id)
        if f is None:
            raise NotFoundError("Source file not found")
        return source_id
    parent = await _load_copy(session, source_id)
    if parent is None:
        raise NotFoundError("Source copy not found")
    resolved = await resolve_chain(session, parent)
    if resolved.root_file_id is None:
        raise BadRequestError("Cannot resolve root file for source copy")
    return resolved.root_file_id


async def validate_source(
    session: AsyncSession, source_type: str, source_id: uuid.UUID
) -> None:
    """确认来源存在（不创建环：新副本 id 尚未生成，天然无环）。"""
    if source_type == "file":
        if await session.get(File, source_id) is None:
            raise NotFoundError("Source file not found")
    else:
        if await _load_copy(session, source_id) is None:
            raise NotFoundError("Source copy not found")


async def child_count(session: AsyncSession, copy_id: uuid.UUID) -> int:
    from sqlalchemy import func

    return int(
        (
            await session.execute(
                select(func.count(Copy.id)).where(
                    Copy.source_type == "copy", Copy.source_id == copy_id
                )
            )
        ).scalar_one()
    )
