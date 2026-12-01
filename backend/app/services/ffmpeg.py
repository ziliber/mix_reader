"""ffmpeg / ffprobe 探测与格式转换预设定义。

- 容器内使用系统安装的 ffmpeg（Docker apt 包，含 libx264/libx265）；
- 本地开发若 PATH 无 ffmpeg，回退到 imageio-ffmpeg 的捆绑二进制（无 libx265，
  仅用于兜底基本探测）；
- 预设定义与检验（视频/图片/小说三个大类）。
"""
from __future__ import annotations

import asyncio
import shutil
from dataclasses import dataclass

import structlog

logger = structlog.get_logger()

# 关键编码器白名单，用于探测 ffmpeg 是否具备转码能力
_KEY_ENCODERS = {"libx264", "libx265", "libvpx-vp9"}


@dataclass
class FfmpegStatus:
    available: bool
    path: str | None
    version: str | None
    encoders: list[str] = None

    def __post_init__(self) -> None:
        if self.encoders is None:
            self.encoders = []


def _locate_binaries() -> tuple[str | None, str | None]:
    """返回 (ffmpeg_path, ffprobe_path)。找不到则尝试 imageio-ffmpeg 兜底。"""
    ffmpeg = shutil.which("ffmpeg")
    ffprobe = shutil.which("ffprobe")
    if not ffmpeg:
        try:
            import imageio_ffmpeg  # type: ignore

            ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
        except Exception:  # noqa: BLE001 - 任何失败都视为不可用
            ffmpeg = None
    return ffmpeg, ffprobe


async def _run(cmd: list[str], timeout: float = 10.0) -> tuple[int, str]:
    try:
        proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.STDOUT,
        )
        stdout, _ = await asyncio.wait_for(proc.communicate(), timeout)
        return proc.returncode or 0, (stdout or b"").decode("utf-8", "replace")
    except (TimeoutError, FileNotFoundError, OSError) as exc:  # pragma: no cover
        return 1, f"ffmpeg run error: {exc}"


async def detect_ffmpeg() -> FfmpegStatus:
    """探测 ffmpeg 是否可用、版本与关键编码器。"""
    path, _ = _locate_binaries()
    if not path:
        return FfmpegStatus(available=False, path=None, version=None)

    version: str | None = None
    encoders: list[str] = []

    code, out = await _run([path, "-version"])
    if code == 0:
        first = out.splitlines()[0] if out else ""
        toks = first.split()
        version = toks[2] if len(toks) > 2 else (first or "unknown")

    code, out = await _run([path, "-encoders"])
    if code == 0:
        for line in out.splitlines():
            toks = line.split()
            if len(toks) >= 2 and toks[1] in _KEY_ENCODERS:
                encoders.append(toks[1])

    return FfmpegStatus(
        available=True,
        path=path,
        version=version,
        encoders=sorted(set(encoders)),
    )


# ---------------- 预设定义 ----------------

_PRESETS: dict[str, dict] = {
    # 视频
    "h264": {
        "label": "H.264 / MP4",
        "media": "video",
        "description": "兼容性最好，CRF 20 slow 近似无损、体积可控",
        "ext": "mp4",
        "args": [
            "-map", "0:v:0",
            "-c:v", "libx264", "-tag:v", "h264",
            "-crf", "20", "-preset", "slow",
            "-c:a", "aac", "-b:a", "96k",
            "-movflags", "+faststart",
            "-map", "0:a:0?",
        ],
    },
    "h265": {
        "label": "H.265 / MP4",
        "media": "video",
        "description": "体积更小（约 H.264 一半），现代设备可播",
        "ext": "mp4",
        "args": [
            "-map", "0:v:0",
            "-c:v", "libx265", "-tag:v", "hevc",
            "-crf", "24", "-preset", "medium",
            "-c:a", "aac", "-b:a", "96k",
            "-movflags", "+faststart",
            "-map", "0:a:0?",
        ],
    },
    # 图片
    "jpg": {
        "label": "JPEG",
        "media": "image",
        "description": "照片通用，q~85 渐进式，保留 ICC/EXIF、移除 GPS",
        "ext": "jpg",
        "args": [
            "-map", "0:v:0",
            "-c:v", "mjpeg", "-q:v", "5",
            "-vf", "format=yuvj420p",
            "-frames:v", "1",
        ],
    },
    "png": {
        "label": "PNG",
        "media": "image",
        "description": "无损，适合图形 / 带透明通道",
        "ext": "png",
        "args": [
            "-map", "0:v:0",
            "-c:v", "png", "-frames:v", "1",
        ],
    },
    # 小说（不经过 ffmpeg）
    "txt": {
        "label": "纯文本 TXT",
        "media": "novel",
        "description": "转为 UTF-8 纯文本",
        "ext": "txt",
        "args": [],
    },
    "md": {
        "label": "Markdown",
        "media": "novel",
        "description": "转为 Markdown（保留段落结构）",
        "ext": "md",
        "args": [],
    },
}


def list_presets(media: str | None = None) -> list[dict]:
    """列出预设；media 可为 video/image/novel；None 返回全部。"""
    items = []
    for key, meta in _PRESETS.items():
        if media is None or meta["media"] == media:
            items.append(
                {
                    "id": key,
                    "label": meta["label"],
                    "media": meta["media"],
                    "description": meta["description"],
                    "ext": meta["ext"],
                }
            )
    return items


def get_preset(preset_id: str, media: str) -> dict:
    """取预设并校验其媒体类型匹配。抛 400 若不匹配。"""
    from app.core.errors import BadRequestError

    meta = _PRESETS.get(preset_id)
    if meta is None:
        raise BadRequestError(
            f"未知预设 '{preset_id}'", {"preset": preset_id}
        )
    if meta["media"] != media:
        raise BadRequestError(
            f"预设 '{preset_id}' 不适用于 {media} 类型",
            {"preset": preset_id, "media": media},
        )
    return meta


def suggest_preset(media: str, src_ext: str) -> str:
    """根据源类型与扩展名给出默认建议预设。"""
    if media == "video":
        return "h265"
    if media == "image":
        return "png" if src_ext in {"png", "gif", "apng", "webp", "svg"} else "jpg"
    if media == "novel":
        return "txt"
    return "h264"


def build_convert_plan(
    media: str, src_ext: str, *, preset: str | None = None, to_ext: str | None = None
) -> dict:
    """构造一次转换的完整计划：目标扩展名、是否经 ffmpeg、参数模板。

    返回 { media, preset, target_ext, via_ffmpeg, args }
    - 小说 via_ffmpeg=False（纯文本处理）；
    - 视频/图片 via_ffmpeg=True。
    """
    from app.core.errors import BadRequestError

    pid = preset or suggest_preset(media, src_ext)
    meta = get_preset(pid, media)
    target_ext = (to_ext or meta["ext"]).lstrip(".").lower()
    if target_ext not in _SUPPORTED_TARGETS.get(media, ()):
        raise BadRequestError(
            f"目标格式 '{to_ext}' 不支持", {"target": to_ext, "media": media}
        )
    via_ffmpeg = meta["media"] in ("video", "image")
    return {
        "media": media,
        "preset": pid,
        "target_ext": target_ext,
        "via_ffmpeg": via_ffmpeg,
        "args": meta["args"],
    }


# 各媒体类型允许的目标扩展名集合
_SUPPORTED_TARGETS: dict[str, tuple[str, ...]] = {
    "video": ("mp4",),
    "image": ("jpg", "jpeg", "png"),
    "novel": ("txt", "md"),
}


def supported_targets(media: str) -> list[str]:
    return list(_SUPPORTED_TARGETS.get(media, ()))