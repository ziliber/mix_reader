"""按扩展名归类媒体类型。"""

NOVEL_EXTS = {"txt", "md", "docx"}
IMAGE_EXTS = {
    "jpg", "jpeg", "png", "webp", "bmp", "tif", "tiff", "svg", "ico",
    "heic", "heif", "avif",
}
ANIMATION_EXTS = {"gif", "apng"}
VIDEO_EXTS = {
    "mp4", "mkv", "avi", "mov", "wmv", "flv", "webm", "m4v",
    "mpg", "mpeg", "ts", "m2ts", "3gp", "rmvb", "rm",
}

SUPPORTED_EXTS = NOVEL_EXTS | IMAGE_EXTS | ANIMATION_EXTS | VIDEO_EXTS


def ext_of(path: str) -> str:
    return path.rsplit(".", 1)[-1].lower() if "." in path else ""


def media_type_for(path: str) -> str:
    ext = ext_of(path)
    if ext in NOVEL_EXTS:
        return "novel"
    if ext in IMAGE_EXTS:
        return "image"
    if ext in ANIMATION_EXTS:
        return "animation"
    if ext in VIDEO_EXTS:
        return "video"
    return "other"


def is_supported(path: str) -> bool:
    return ext_of(path) in SUPPORTED_EXTS
