import contextlib
import uuid
from urllib.parse import quote

from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.responses import StreamingResponse
from sqlalchemy import delete as sa_delete
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_db
from app.core.errors import BadRequestError, NotFoundError
from app.models.copy import Copy
from app.models.file import File
from app.repositories import file_repo, org_repo
from app.schemas.file import DeleteResult, FileListOut, FileOut, FileUpdate, TextOut
from app.services import content as content_svc
from app.services.filesystem import get_filesystem

router = APIRouter(prefix="/files", tags=["files"])


async def _get(session: AsyncSession, file_id: uuid.UUID) -> tuple[File, int]:
    row = await file_repo.get_with_copy_count(session, file_id)
    if row is None:
        raise NotFoundError("File not found")
    return row


def _out(f: File, copy_count: int) -> FileOut:
    return FileOut.model_validate(f).model_copy(update={"copy_count": copy_count})


def _lib(session: AsyncSession, f: File):
    from app.models.library import Library

    return session.get(Library, f.library_id)


@router.get("", response_model=FileListOut)
async def list_files(
    library_id: uuid.UUID | None = None,
    media_type: str | None = None,
    keyword: str | None = None,
    tag: str | None = None,
    favorite: bool | None = None,
    include_missing: bool = False,
    sort: str = Query("name", pattern="^(name|size|mtime|created_at|updated_at)$"),
    order: str = Query("asc", pattern="^(asc|desc)$"),
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
    session: AsyncSession = Depends(get_db),
):
    rows, total = await file_repo.list_files(
        session,
        library_id=library_id,
        media_type=media_type,
        keyword=keyword,
        tag=tag,
        favorite=favorite,
        include_missing=include_missing,
        sort=sort,
        order=order,
        limit=limit,
        offset=offset,
    )
    return FileListOut(
        items=[_out(f, cc) for f, cc in rows],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get("/{file_id}", response_model=FileOut)
async def get_file(file_id: uuid.UUID, session: AsyncSession = Depends(get_db)):
    f, cc = await _get(session, file_id)
    return _out(f, cc)


@router.get("/{file_id}/content", include_in_schema=True)
async def file_content(
    file_id: uuid.UUID,
    request: Request,
    session: AsyncSession = Depends(get_db),
):
    """二进制内容流，支持 HTTP Range（视频拖动 / 浏览器分段加载）。"""
    return await _content_response(file_id, request, session)


@router.head("/{file_id}/content", include_in_schema=False)
async def file_content_head(
    file_id: uuid.UUID,
    request: Request,
    session: AsyncSession = Depends(get_db),
):
    """HEAD：只返回头部，便于探测资源是否可达 / 获取大小范围。"""
    return await _content_response(file_id, request, session)


async def _content_response(file_id, request, session):
    f, _ = await _get(session, file_id)
    lib = await _lib(session, f)
    if lib is None:
        raise NotFoundError("Library not found")
    size = content_svc.stat_size(lib, f)
    mime = content_svc.guess_mime(f.name)
    disp = f"inline; filename*=UTF-8''{quote(f.name)}"
    length = size
    status = 200
    start, end = 0, max(size - 1, 0)
    headers = {"Accept-Ranges": "bytes", "Content-Length": str(length),
               "Content-Disposition": disp, "Cache-Control": "private, max-age=3600"}
    if request.method != "HEAD":
        rng = content_svc.parse_range(request.headers.get("range"), size)
        if rng is not None:
            start, end = rng
            status = 206
            length = end - start + 1
            headers["Content-Length"] = str(length)
            headers["Content-Range"] = f"bytes {start}-{end}/{size}"
    if request.method == "HEAD":
        return Response(status_code=status, media_type=mime, headers=headers)
    return StreamingResponse(
        content_svc.iter_file_range(lib, f, start, end),
        status_code=status,
        media_type=mime,
        headers=headers,
    )


@router.get("/{file_id}/text", response_model=TextOut)
async def file_text(
    file_id: uuid.UUID,
    simplify: bool | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(0, ge=0, le=200000, description="0 = 全部段落"),
    session: AsyncSession = Depends(get_db),
):
    """文本正文：编码自动检测，按段落切分；simplify 默认取文件持久开关（Q6）。"""
    f, _ = await _get(session, file_id)
    if f.media_type != "text":
        raise BadRequestError("Text endpoint is only for text files")
    lib = await _lib(session, f)
    if lib is None:
        raise NotFoundError("Library not found")
    use_simplify = f.simplify if simplify is None else simplify
    text = content_svc.load_text_content(lib, f, use_simplify)
    total = len(text.paragraphs)
    end = total if limit == 0 else min(offset + limit, total)
    return TextOut(
        file_id=f.id,
        encoding=text.encoding,
        offset=offset,
        limit=end - offset,
        total_paragraphs=total,
        paragraphs=text.paragraphs[offset:end],
        simplify=text.simplified,
    )


@router.patch("/{file_id}", response_model=FileOut)
async def update_file(
    file_id: uuid.UUID,
    payload: FileUpdate,
    session: AsyncSession = Depends(get_db),
):
    f, _ = await _get(session, file_id)
    lib = await _lib(session, f)
    data = payload.model_dump(exclude_unset=True)
    # 收藏开关是独立收藏表(favorite)的布尔镜像：这里同步回权威表。
    fav_pending = data.pop("favorite", None)

    if "path" in data and data["path"] is not None:
        new_rel = data["path"].strip("/")
        if not new_rel or ".." in new_rel.split("/"):
            raise BadRequestError("Invalid target path")
        if lib is None:
            raise NotFoundError("Library not found")
        fs = get_filesystem(lib)
        old_abs = content_svc.absolute_path(lib, f)
        new_abs = f"{lib.root_uri.rstrip('/')}/{new_rel}"
        if old_abs != new_abs:
            if fs.exists(new_abs):
                raise BadRequestError("Target path already exists")
            parent = new_abs.rsplit("/", 1)[0]
            with contextlib.suppress(NotImplementedError, OSError):
                fs.makedirs(parent, exist_ok=True)
            fs.mv(old_abs, new_abs)
        f.path = new_rel
        data.pop("path")

    for key, value in data.items():
        setattr(f, key, value)

    if fav_pending is not None:
        f.favorite = fav_pending
        await org_repo.favorite_set_bool(session, "file", f.id, fav_pending)

    await session.commit()
    await session.refresh(f)
    cc = await file_repo.count_copies_pointing_to(session, f.id)
    return _out(f, cc)


@router.delete("/{file_id}", response_model=DeleteResult)
async def delete_file(
    file_id: uuid.UUID,
    physical: bool = Query(False, description="true=同时删除磁盘原文件；默认仅移出索引"),
    session: AsyncSession = Depends(get_db),
):
    f, _ = await _get(session, file_id)
    lib = await _lib(session, f)
    if physical and lib is not None:
        fs = get_filesystem(lib)
        abs_path = content_svc.absolute_path(lib, f)
        try:
            if fs.exists(abs_path):
                fs.rm(abs_path)
        except Exception as exc:
            raise BadRequestError(f"Physical delete failed: {exc}") from exc

    # 副本（含链式后代）保留但标记 orphaned，不级联丢失（P1/P2）。
    result = await session.execute(
        update(Copy)
        .where(
            (Copy.root_file_id == file_id)
            | ((Copy.source_type == "file") & (Copy.source_id == file_id))
        )
        .values(orphaned=True)
    )
    orphaned = result.rowcount or 0
    # 文件删除后，其独立收藏记录一并清理（镜像 bool 已随记录删除）。
    await org_repo.favorite_set_bool(session, "file", file_id, False)
    await session.execute(sa_delete(File).where(File.id == file_id))
    await session.commit()
    return DeleteResult(deleted=True, physical=physical, orphaned_copies=orphaned)
