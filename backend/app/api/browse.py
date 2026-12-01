"""目录浏览 API：新建阅读库前选择目录（不依赖已建库）。

支持 local / smb / webdav 三种协议。前端用它驱动「目录选择框」：
- local：path 为后端可访问的绝对路径，可逐级浏览到系统根目录。
- smb：root_uri 为共享起始目录，凭据由 query 传入（host / username / password）。
- webdav：root_uri 为 WebDAV 根, 凭据含 base_url / username / password。
"""
from __future__ import annotations

import os

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_db
from app.core.errors import BadRequestError, NotFoundError
from app.services.filesystem import get_filesystem_for

router = APIRouter(prefix="/browse", tags=["browse"])


def _snapshot(path: str) -> tuple[str, str | None]:
    """返回 (normpath, parent)。parent 为 None 表示已在根。"""
    norm = os.path.normpath(path)
    parent = os.path.dirname(norm.rstrip("/"))
    if parent == norm or not parent:
        parent = None
    return norm, parent


def _local_root(start: str) -> str:
    """local 浏览起点：显式传绝对路径用之，否则回退到系统/工作盘根。"""
    abs_start = os.path.abspath(os.path.expanduser(start)) if start else os.path.abspath(
        os.sep
    )
    return abs_start


def _ls_local(path: str):
    path, parent = _snapshot(path if os.path.isabs(path) else _local_root(path))
    try:
        names = sorted(os.listdir(path))
    except FileNotFoundError as exc:
        raise NotFoundError(f"Directory not found: {path}") from exc
    except PermissionError as exc:
        raise NotFoundError(f"No permission: {path}") from exc

    items = []
    for name in names:
        try:
            full = os.path.join(path, name)
            is_dir = os.path.isdir(full)
            st = os.stat(full)
        except (PermissionError, OSError):
            continue
        items.append(
            {
                "name": name,
                "path": full.replace("\\", "/"),
                "type": "directory" if is_dir else "file",
                "size": None if is_dir else st.st_size,
            }
        )
    return {
        "items": items,
        "current": path.replace("\\", "/"),
        "parent": parent.replace("\\", "/") if parent else None,
        "root": None,
    }


def _ls_remote(protocol: str, fs, root_uri: str, path: str, creds: dict):
    """smb / webdav：以 root_uri 拼接相对 path 为浏览上下文。"""
    if not root_uri:
        raise BadRequestError(f"{protocol}: 需要 root_uri 作为浏览起点")
    base = root_uri.rstrip("/")
    rel = path.strip("/")
    target = f"{base}/{rel}" if rel else base
    try:
        entries = fs.ls(target, detail=True)
    except Exception as exc:
        raise NotFoundError(f"Browse failed ({protocol}): {exc}") from exc

    items = [
        {
            "name": e.get("name", "").rsplit("/", 1)[-1],
            "path": e.get("name", ""),
            "type": e.get("type") if e.get("type") in ("directory", "file") else "",
            "size": e.get("size") if e.get("type") != "directory" else None,
        }
        for e in entries
    ]
    # 父路径：去掉最后一段
    parent = None
    if rel:
        parent = "/".join(rel.split("/")[:-1])
    return {
        "items": items,
        "current": f"{base}/{rel}" if rel else base,
        "parent": f"{base}/{parent}" if parent else None,
        "root": base,
    }


@router.get("")
async def browse(
    protocol: str = Query(default="local"),
    root_uri: str = Query(default=""),
    path: str = Query(default=""),
    host: str = Query(default=""),
    base_url: str = Query(default=""),
    username: str = Query(default=""),
    password: str = Query(default=""),
    session: AsyncSession = Depends(get_db),  # noqa: ARG001 - 保持依赖注入签名一致
):
    creds = {
        "host": host,
        "base_url": base_url,
        "username": username,
        "password": password,
    }

    if protocol == "local":
        return _ls_local(path or root_uri)

    try:
        fs = get_filesystem_for(protocol, root_uri, creds)
    except Exception as exc:  # noqa: BLE001
        raise BadRequestError(f"无法连接 {protocol}: {exc}") from exc

    return _ls_remote(protocol, fs, root_uri, path, creds)