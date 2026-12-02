"""格式转换：视频/图片走 ffmpeg，小说走纯文本处理；产物落原目录并关联副本。

产物策略（Q1）：
- 写入原文件所在目录，文件名在原文件名后追加标识（如 movie.mp4 -> movie.h265.mp4）；
- 新增不覆盖：若目标名已存在，追加序号（movie.h265.mp4 -> movie.h265.1.mp4）；
- 通过 format_convert 副本的 artifact_path 关联（存库根相对路径），
  前端经 /copies/{id}/artifact 流式读取。

协议处理：
- local：直接操作磁盘路径（ffmpeg 为外部进程，需真实本地文件）；
- smb/webdav：先拉源到本地临时目录转换，再把产物读回并写回远程同目录。
"""
from __future__ import annotations

import asyncio
import os
import shutil
import uuid

import structlog
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import BadRequestError, NotFoundError
from app.models.copy import Copy
from app.models.file import File
from app.models.library import Library
from app.services import content, ffmpeg, filesystem
from app.services.media import ext_of, media_type_for

logger = structlog.get_logger()

# 标识映射：预设 -> 命名片段
_PRESET_TAG = {"h264": "h264", "h265": "h265", "jpg": "jpg", "png": "png", "txt": "txt", "md": "md"}


def plan_output_relpath(lib: Library, f: File, *, preset: str, target_ext: str) -> str:
    """计算产物在库内的相对路径（相对 root_uri），保证新增不覆盖。

    命名规则：`{stem}.{tag}.{ext}`，但当 tag 与目标扩展名相同时（纯换格式，
    如 txt→md、png 无损转 png）省略 tag，避免 `源文件.md.md` 这类重复。
    """
    stem = f.path.rsplit(".", 1)[0] if "." in f.path else f.path
    tag = _PRESET_TAG.get(preset, preset)
    display = f"{stem}.{target_ext}" if tag == target_ext else f"{stem}.{tag}.{target_ext}"
    fs = filesystem.get_filesystem(lib)
    n = 1
    while True:
        # 序号从 1 开始：主名(无序号)冲突后依次 .1 .2 .3 ...
        candidate = (
            display
            if n == 1
            else f"{stem}.{tag}.{n - 1}.{target_ext}"
        )
        abs_candidate = _fs_join(lib, candidate)
        try:
            if not fs.exists(abs_candidate):
                return candidate
        except Exception:  # noqa: BLE001 - 探测失败视为不存在
            return candidate
        n += 1


def _fs_join(lib: Library, rel: str) -> str:
    root = lib.root_uri.rstrip("/")
    rel = rel.lstrip("/")
    return f"{root}/{rel}"


def _rel_to_absolute(lib: Library, rel: str) -> str:
    return _fs_join(lib, rel)


# ---------------- 小说转换（无 ffmpeg） ----------------

async def _convert_novel(
    session: AsyncSession,
    lib: Library,
    f: File,
    plan: dict,
    out_rel: str,
    progress_cb=None,
) -> ConvertResult:
    text = await asyncio.to_thread(
        _load_novel, lib, f
    )
    target_ext = plan["target_ext"]
    try:
        out_text = _text_to_md(text) if target_ext == "md" else _text_to_txt(text)
    except Exception as exc:  # noqa: BLE001
        raise BadRequestError(f"小说转换失败: {exc}") from exc

    fs = filesystem.get_filesystem(lib)
    abs_out = _fs_join(lib, out_rel)
    await asyncio.to_thread(
        _write_bytes, fs, abs_out, out_text.encode("utf-8"), out_rel
    )
    if progress_cb is not None:
        progress_cb(2, 3)  # 文本已写出
    return ConvertResult(
        artifact_rel=out_rel,
        size=len(out_text.encode("utf-8")),
        note="text",
    )


def _load_novel(lib: Library, f: File) -> str:
    raw = content.read_all_bytes(lib, f)
    if ext_of(f.name) == "docx":
        from app.services.content import extract_docx_text

        return extract_docx_text(raw)
    text, _enc = content.decode_text(raw)
    return text


def _text_to_txt(text: str) -> str:
    # 归一化换行（Windows -> \n），保持段落（空行分隔）
    return text.replace("\r\n", "\n").replace("\r", "\n")


def _text_to_md(text: str) -> str:
    txt = _text_to_txt(text)
    # 基础 Markdown 化：连续空行分隔为段落，无额外转义
    return txt


def _write_bytes(fs, abs_path: str, data: bytes, rel: str) -> None:
    with fs.open(abs_path, "wb") as fp:
        fp.write(data)


# ---------------- ffmpeg 转换（视频/图片） ----------------

async def _convert_media(
    lib: Library,
    f: File,
    plan: dict,
    out_rel: str,
    progress_cb=None,
) -> ConvertResult:
    ffmpeg_path, _ = ffmpeg._locate_binaries()
    if not ffmpeg_path:
        raise BadRequestError(
            "ffmpeg 不可用，无法进行媒体转换。请先安装 ffmpeg（容器镜像已内置）。"
        )

    fs = filesystem.get_filesystem(lib)
    src_abs = _fs_join(lib, f.path)
    out_abs = _fs_join(lib, out_rel)

    # 源文件存在性前置检查（尤其 local：若库根目录未挂载/文件缺失，ffmpeg 只会报晦涩的
    # "No such file"。这里直接给可读错误，避免用户排查无头绪）
    try:
        exists = await asyncio.to_thread(fs.exists, src_abs)
    except Exception as exc:  # noqa: BLE001 - 探测失败可能是协议/权限问题
        raise BadRequestError(
            f"无法访问源文件（{src_abs}）：{exc}。请确认阅读库根目录是否已正确挂载。"
        ) from exc
    if not exists:
        raise BadRequestError(
            f"找不到源文件：{src_abs}。该文件在磁盘上不存在（可能已被删除，"
            "或阅读库根目录未挂载到容器）。请先同步阅读库或检查挂载配置。"
        )

    # 判断是否需要本地中间目录（smb/webdav 无法直接喂给 ffmpeg）
    need_local = lib.protocol != "local"
    import tempfile

    tmpdir = tempfile.mkdtemp(prefix="mix_convert_") if need_local else None
    local_in = src_abs
    local_out = os.path.join(tmpdir, "out." + plan["target_ext"]) if tmpdir else out_abs

    try:
        if need_local:
            # 拉源到本地临时文件
            local_in = os.path.join(tmpdir, "src." + ext_of(f.path))
            data = await asyncio.to_thread(fs.cat, src_abs)
            with open(local_in, "wb") as fp:
                fp.write(data)

        # 组装 ffmpeg 命令
        args = plan["args"]
        cmd = [ffmpeg_path, "-y", "-i", local_in, *args, local_out]
        logger.info("convert_run", file=f.path, preset=plan["preset"], cmd=" ".join(cmd[-12:]))

        # 运行并解析进度
        try:
            await _run_ffmpeg(cmd, f, progress_cb)
        except Exception:
            # 转换失败：清理 `-y` 可能留下的空/残缺产物，避免占用命名序号
            if not need_local:
                try:
                    await asyncio.to_thread(fs.rm, out_abs)
                    logger.info("convert_cleanup_artifact", file=f.path, out=out_rel)
                except Exception:  # noqa: BLE001
                    pass
            raise

        # 读取产物
        if need_local:
            with open(local_out, "rb") as fp:
                out_data = fp.read()
            await asyncio.to_thread(_write_bytes, fs, out_abs, out_data, out_rel)
            size = len(out_data)
        else:
            info = await asyncio.to_thread(fs.info, out_abs)
            size = int(info.get("size") or 0)

        return ConvertResult(artifact_rel=out_rel, size=size, note="ffmpeg")
    finally:
        if tmpdir:
            shutil.rmtree(tmpdir, ignore_errors=True)


async def _run_ffmpeg(cmd: list[str], f: File, progress_cb=None) -> None:
    """执行 ffmpeg，解析 encoding progress（掐至两帧/时间戳）回报进度。"""
    proc = await asyncio.create_subprocess_exec(
        *cmd,
        stdout=asyncio.subprocess.DEVNULL,
        stderr=asyncio.subprocess.PIPE,
    )

    assert proc.stderr is not None
    stderr_data = await proc.stderr.read()
    # 若带 -progress 需要流式，此处简化：进程结束一次性读 stderr
    code = await proc.wait()

    if code != 0:
        err_txt = stderr_data.decode("utf-8", "replace")[-2000:]
        last_line = err_txt.splitlines()[-1] if err_txt else ""
        raise BadRequestError(f"ffmpeg 转换失败 (exit {code}): {last_line}")

    if progress_cb is not None:
        progress_cb(2, 3)  # 媒体转换已执行完毕


# ---------------- 副本创建与主入口 ----------------

class ConvertResult:
    __slots__ = ("artifact_rel", "size", "note")

    def __init__(self, artifact_rel: str, size: int, note: str) -> None:
        self.artifact_rel = artifact_rel
        self.size = size
        self.note = note


async def convert_file(
    session: AsyncSession,
    file_id: uuid.UUID,
    *,
    preset: str | None = None,
    to_ext: str | None = None,
    progress_cb=None,
) -> dict:
    """对单个文件执行格式转换：产物流入原目录，创建 format_convert 副本。

    返回 { copy_id, artifact_path, size, preset, target_ext, note }。
    """
    f = await session.get(File, file_id)
    if f is None:
        raise NotFoundError("File not found")
    lib = await session.get(Library, f.library_id)
    if lib is None:
        raise NotFoundError("Library not found")

    media = media_type_for(f.name)
    if media not in ("video", "image", "novel"):
        raise BadRequestError(
            f"不支持转换 {media} 类型文件", {"media": media}
        )

    src_ext = ext_of(f.path)
    plan = ffmpeg.build_convert_plan(media, src_ext, preset=preset, to_ext=to_ext)

    # 防止原地转换（原位同格式无意义）
    if plan["target_ext"] == src_ext and preset is None:
        # 仍允许显式指定预设转同格式（如重压缩），此处仅提示
        pass

    if progress_cb is not None:
        progress_cb(1, 3)  # 已进入转换执行

    # 产物路径（新增不覆盖）
    out_rel = plan_output_relpath(lib, f, preset=plan["preset"], target_ext=plan["target_ext"])

    if plan["via_ffmpeg"]:
        result = await _convert_media(lib, f, plan, out_rel, progress_cb)
    else:
        result = await _convert_novel(session, lib, f, plan, out_rel, progress_cb)

    # 创建 format_convert 副本并关联 artifact_path
    copy = Copy(
        source_type="file",
        source_id=f.id,
        root_file_id=f.id,
        kind="format_convert",
        title=f"转换：{f.name} → {result.artifact_rel.rsplit('/',1)[-1]}",
        description=None,
        params={
            "from": src_ext,
            "to": plan["target_ext"],
            "preset": plan["preset"],
            "artifact_size": result.size,
        },
        artifact_path=result.artifact_rel,
        favorite=False,
        orphaned=False,
    )
    session.add(copy)
    await session.commit()
    await session.refresh(copy)

    if progress_cb is not None:
        progress_cb(3, 3)  # 完成

    return {
        "copy_id": str(copy.id),
        "artifact_path": result.artifact_rel,
        "size": result.size,
        "preset": plan["preset"],
        "target_ext": plan["target_ext"],
        "note": result.note,
    }


# ---------------- 产物读取 ----------------

async def read_artifact(session: AsyncSession, copy_id: uuid.UUID):
    """返回 (abs_path, mime, display_name) 供 artifact 端点流式返回。"""
    c = await session.get(Copy, copy_id)
    if c is None:
        raise NotFoundError("Copy not found")
    if not c.artifact_path:
        raise NotFoundError("Copy has no artifact (convert 副本才有)")
    # 溯源根文件所在库
    if c.root_file_id is None:
        raise NotFoundError("Cannot resolve root file")
    root = await session.get(File, c.root_file_id)
    if root is None:
        raise NotFoundError("Root file not found")
    lib = await session.get(Library, root.library_id)
    if lib is None:
        raise NotFoundError("Library not found")
    abs_path = _fs_join(lib, c.artifact_path)
    display = c.artifact_path.rsplit("/", 1)[-1]
    mime = content.guess_mime(display)
    return abs_path, mime, display