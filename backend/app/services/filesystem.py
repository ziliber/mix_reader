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
    protocol = library.protocol

    if protocol == "local":
        return fsspec.filesystem("file")

    if protocol == "smb":
        host = creds.get("host", "")
        return fsspec.filesystem(
            "smb",
            host=host,
            username=creds.get("username"),
            password=creds.get("password"),
        )

    if protocol == "webdav":
        base_url = creds.get("base_url", library.root_uri)
        return fsspec.filesystem(
            "webdav",
            base_url=base_url,
            auth=(creds.get("username", ""), creds.get("password", "")),
        )

    raise BadRequestError(f"Unsupported protocol: {protocol}")
