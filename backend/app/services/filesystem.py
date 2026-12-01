"""fsspec 统一文件系统抽象：local / smb / webdav。"""

import json

import fsspec
from fsspec import AbstractFileSystem

from app.core.errors import BadRequestError
from app.models.library import Library


def _credentials(ref: str | None) -> dict:
    if not ref:
        return {}
    try:
        return json.loads(ref)
    except json.JSONDecodeError:
        return {}


def get_filesystem(library: Library) -> AbstractFileSystem:
    creds = _credentials(library.credentials_ref)
    return get_filesystem_for(library.protocol, library.root_uri, creds)


def get_filesystem_for(
    protocol: str, root_uri: str, creds: dict | None = None
) -> AbstractFileSystem:
    """按协议构造可浏览的 fsspec 文件系统（不依赖已建库，供新建库前的目录选择）。

    - local：直接文件系统（浏览路径为绝对路径）。
    - smb：由 host + 凭据连接，root_uri 为共享里的起始目录。
    - webdav：由 base_url + 凭据连接，root_uri 为 WebDAV 根下的起始目录。
    """
    creds = creds or {}

    if protocol == "local":
        return fsspec.filesystem("file")

    if protocol == "smb":
        return fsspec.filesystem(
            "smb",
            host=creds.get("host", ""),
            username=creds.get("username"),
            password=creds.get("password"),
        )

    if protocol == "webdav":
        base_url = creds.get("base_url") or root_uri or "/"
        return fsspec.filesystem(
            "webdav",
            base_url=base_url,
            auth=(creds.get("username", ""), creds.get("password", "")),
        )

    raise BadRequestError(f"Unsupported protocol: {protocol}")
