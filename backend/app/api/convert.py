"""格式转换 API：ffmpeg 探测、预设/格式列表、转换任务、产物读取。"""
from __future__ import annotations

import uuid
from urllib.parse import quote

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_db
from app.core.errors import BadRequestError, NotFoundError
from app.models.file import File as FileModel
from app.models.library import Library as LibraryModel
from app.models.task import Task
from app.schemas.task import TaskOut
from app.services import convert as convert_svc
from app.services import ffmpeg

router = APIRouter(prefix="/convert", tags=["convert"])


@router.get("/detect-ffmpeg")
async def detect_ffmpeg():
    """探测 ffmpeg 是否可用、版本与关键编码器（libx264/libx265...）。"""
    status = await ffmpeg.detect_ffmpeg()
    return {
        "available": status.available,
        "path": status.path,
        "version": status.version,
        "encoders": status.encoders,
        "download_hint": (
            None
            if status.available
            else "容器镜像已内置 ffmpeg；本地开发请用 `ffmpeg` 或 imageio-ffmpeg 兜底。"
        ),
    }


@router.get("/presets")
async def list_presets(media: str | None = Query(default=None)):
    """列出转换预设；media 可为 video/image/novel。"""
    if media and media not in ("video", "image", "novel"):
        raise BadRequestError(f"media 仅支持 video/image/novel，收到 {media}")
    return {"items": ffmpeg.list_presets(media)}


@router.get("/formats")
async def list_formats(media: str | None = Query(default=None)):
    """列出各媒体类型支持的目标格式。"""
    media_list = [media] if media else ["video", "image", "novel"]
    out = {}
    for m in media_list:
        out[m] = ffmpeg.supported_targets(m)
    return out


@router.post("", response_model=TaskOut, status_code=202)
async def create_convert(
    file_id: uuid.UUID = Query(...),
    preset: str | None = Query(default=None),
    to_ext: str | None = Query(default=None),
    session: AsyncSession = Depends(get_db),
):
    """创建单个文件的格式转换任务（后台执行，复用任务中心进度/取消/重试）。"""
    # 前置校验：文件存在 + 可转换 + 预设/格式合法（提前 400，不浪费任务）
    f = await session.get(FileModel, file_id)
    if f is None:
        raise NotFoundError("File not found")
    lib = await session.get(LibraryModel, f.library_id)
    if lib is None:
        raise NotFoundError("Library not found")
    from app.services.media import ext_of, media_type_for

    media = media_type_for(f.name)
    if media not in ("video", "image", "novel"):
        raise BadRequestError(f"不支持转换 {media} 类型文件", {"media": media})
    ffmpeg.build_convert_plan(media, ext_of(f.path), preset=preset, to_ext=to_ext)

    if media in ("video", "image"):
        status = await ffmpeg.detect_ffmpeg()
        if not status.available:
            raise BadRequestError("ffmpeg 不可用，无法进行媒体转换")

    t = Task(
        type="convert_file",
        payload={
            "file_id": str(file_id),
            "preset": preset,
            "to_ext": to_ext,
        },
    )
    session.add(t)
    await session.commit()
    await session.refresh(t)
    return TaskOut.model_validate(t)


@router.get("/copies/{copy_id}/artifact")
async def artifact_stream(copy_id: uuid.UUID, session: AsyncSession = Depends(get_db)):
    """流式返回 format_convert 副本的产物内容（图片/视频/txt/md）。"""
    abs_path, mime, display = await convert_svc.read_artifact(session, copy_id)
    import asyncio

    async def gen():
        with open(abs_path, "rb") as fh:
            while True:
                chunk = fh.read(256 * 1024)
                if not chunk:
                    break
                yield chunk
                await asyncio.sleep(0)

    return StreamingResponse(
        gen(),
        media_type=mime,
        headers={
            "Content-Disposition": (
                f"inline; filename*=UTF-8''{quote(display)}; filename=\"artifact\""
            )
        },
    )