"""文件内容读取：fsspec 统一、编码检测、繁简转换、HTTP Range 流。

- 二进制（图片/视频/动图/docx）：支持 Range，供 video 拖动进度、浏览器按需加载。
- 文本（txt/md/docx）：编码自动检测，按段落切分，可选繁转简（Q6）。
"""
from __future__ import annotations

import mimetypes
import re
from collections.abc import Iterator
from dataclasses import dataclass

from app.core.errors import BadRequestError
from app.models.file import File
from app.models.library import Library
from app.services.filesystem import get_filesystem
from app.services.media import ext_of

CHUNK = 256 * 1024
RANGE_RE = re.compile(r"bytes=(\d*)-(\d*)")

EXTRA_MIME = {
    "mkv": "video/x-matroska", "avi": "video/x-msvideo", "mov": "video/quicktime",
    "wmv": "video/x-ms-wmv", "flv": "video/x-flv", "webm": "video/webm",
    "m4v": "video/x-m4v", "ts": "video/mp2t", "m2ts": "video/mp2t",
    "3gp": "video/3gpp", "rmvb": "application/vnd.rn-realmedia-vbr",
    "rm": "application/vnd.rn-realmedia", "apng": "image/apng",
    "heic": "image/heic", "heif": "image/heif", "avif": "image/avif",
    "svg": "image/svg+xml", "ico": "image/x-icon",
    "md": "text/markdown; charset=utf-8", "txt": "text/plain; charset=utf-8",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}


def absolute_path(lib: Library, f: File) -> str:
    root = lib.root_uri.rstrip("/")
    rel = f.path.lstrip("/")
    return f"{root}/{rel}" if rel else root


def guess_mime(name: str) -> str:
    ext = ext_of(name)
    if ext in EXTRA_MIME:
        return EXTRA_MIME[ext]
    return mimetypes.guess_type(name)[0] or "application/octet-stream"


def stat_size(lib: Library, f: File) -> int:
    """优先用文件系统实时大小，回退 DB 记录。"""
    fs = get_filesystem(lib)
    try:
        info = fs.info(absolute_path(lib, f))
        return int(info.get("size") or f.size)
    except Exception:
        return f.size


def parse_range(header: str | None, size: int) -> tuple[int, int] | None:
    """返回 (start, end) 闭区间；None 表示无 Range；非法抛 400。"""
    if not header:
        return None
    m = RANGE_RE.fullmatch(header.strip())
    if not m:
        raise BadRequestError(f"Invalid Range header: {header}")
    start_s, end_s = m.group(1), m.group(2)
    if not start_s and not end_s:
        raise BadRequestError("Empty Range")
    if not start_s:
        suffix = int(end_s)
        if suffix <= 0:
            raise BadRequestError("Invalid suffix Range")
        start = max(0, size - suffix)
        end = size - 1
    else:
        start = int(start_s)
        end = int(end_s) if end_s else size - 1
        end = min(end, size - 1)
    if start > end or start >= size:
        raise BadRequestError("Range not satisfiable")
    return start, end


def iter_file_range(
    lib: Library, f: File, start: int, end: int, chunk: int = CHUNK
) -> Iterator[bytes]:
    fs = get_filesystem(lib)
    path = absolute_path(lib, f)
    with fs.open(path, "rb") as fh:
        fh.seek(start)
        remaining = end - start + 1
        while remaining > 0:
            data = fh.read(min(chunk, remaining))
            if not data:
                break
            remaining -= len(data)
            yield data


def read_all_bytes(lib: Library, f: File) -> bytes:
    fs = get_filesystem(lib)
    with fs.open(absolute_path(lib, f), "rb") as fh:
        return fh.read()


ENCODINGS = ("utf-8", "gb18030", "big5")


def decode_text(raw: bytes) -> tuple[str, str]:
    # 单独处理 UTF-8 BOM，名称统一归一化为 utf-8，避免暴露 utf-8-sig 这类内部细节。
    if raw.startswith(b"\xef\xbb\xbf"):
        return raw.decode("utf-8-sig"), "utf-8"
    for enc in ENCODINGS:
        try:
            return raw.decode(enc), enc
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", errors="replace"), "utf-8(replace)"


def to_simplified(text: str) -> tuple[str, bool]:
    """繁转简：优先 opencc，未安装时回退 zhconv，均不可用则原样返回。"""
    try:
        from opencc import OpenCC  # type: ignore[import-not-found]

        return OpenCC("t2s").convert(text), True
    except ImportError:
        pass
    try:
        import zhconv  # type: ignore[import-not-found]

        return zhconv.convert(text, "zh-cn"), True
    except ImportError:
        return text, False


def extract_docx_text(raw: bytes) -> str:
    import io

    from docx import Document  # type: ignore[import-not-found]

    doc = Document(io.BytesIO(raw))
    return "\n".join(p.text for p in doc.paragraphs)


@dataclass
class TextContent:
    paragraphs: list[str]
    encoding: str
    simplified: bool


def load_text_content(lib: Library, f: File, simplify: bool) -> TextContent:
    raw = read_all_bytes(lib, f)
    if ext_of(f.name) == "docx":
        text, enc = extract_docx_text(raw), "docx"
    else:
        text, enc = decode_text(raw)
    if simplify:
        text, ok = to_simplified(text)
    else:
        ok = False
    # 统一换行、保留段落（空行作为段落间隔，供虚拟列表渲染）
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    paragraphs = [line for line in text.split("\n")]
    return TextContent(paragraphs=paragraphs, encoding=enc, simplified=ok)
