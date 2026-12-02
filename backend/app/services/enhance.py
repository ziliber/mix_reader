"""AI 批量增强：打标签 / 写描述 / 生成剧情大纲。

以后台任务运行（复用任务中心），对一批 file 逐个调用对话模型，
把结果写入 file.description 或创建/更新 tag。提示词来自 prompt_template。
"""
from __future__ import annotations

import uuid

import structlog
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import BadRequestError
from app.models.ai import AIConfig
from app.models.file import File
from app.models.library import Library
from app.models.organization import Tag, Tagging
from app.repositories import ai_repo, org_repo
from app.services.ai_client import build_client, format_prompt
from app.services.content import load_text_content

logger = structlog.get_logger()

ENHANCE_KINDS = {"tag", "describe", "outline"}
_ESCAPE_TEMPLATE = {
    "tag": "tag_file",
    "describe": "describe_file",
    "outline": "outline_file",
}


async def _get_chat_ai(session: AsyncSession, config_id: uuid.UUID | None) -> AIConfig:
    if config_id:
        ai = await session.get(AIConfig, config_id)
    else:
        ai = await ai_repo.ai_config_get_by_purpose(session, "chat")
    if ai is not None and ai.purpose != "chat":
        # 允许 embedding 配置被误选时报错提示
        raise BadRequestError("请选择 purpose=chat 的模型配置")
    if ai is None:
        raise BadRequestError("尚未配置对话模型（chat）")
    return ai


async def _preview_text(
    session: AsyncSession, lib: Library, file: File, max_len: int = 4000
) -> str:
    try:
        text = load_text_content(lib, file, simplify=True).text
    except Exception:
        return ""
    return text[:max_len]


def _parse_tags(resp: str) -> list[str]:
    return [t.strip() for t in resp.replace("，", ",").split(",") if t.strip()]


async def _enhance_file(
    session: AsyncSession,
    lib: Library,
    file: File,
    ai: AIConfig,
    kind: str,
    template_key: str,
) -> None:
    text = await _preview_text(session, lib, file)
    tpl = await ai_repo.prompt_get(session, template_key)
    template = tpl.content if tpl else "{title}\n{text}"
    client = build_client(ai)
    prompt = format_prompt(template, title=file.name, text=text)
    resp = await client.chat.completions.create(
        model=ai.model,
        messages=[{"role": "user", "content": prompt}],
        temperature=float(ai.params.get("temperature", 0.4)),
    )
    content = resp.choices[0].message.content or ""

    if kind == "tag":
        for tag_name in _parse_tags(content):
            tag = await org_repo.tag_get_by_name(session, tag_name)
            if tag is None:
                tag = Tag(name=tag_name)
                session.add(tag)
                await session.flush()
            if not await org_repo.tagging_exists(session, tag.id, "file", file.id):
                session.add(Tagging(tag_id=tag.id, target_type="file", target_id=file.id))
        await session.commit()
    elif kind == "describe":
        file.description = content.strip()
        await session.commit()
    elif kind == "outline":
        file.description = f"[大纲] {content.strip()}"  # 大纲写入描述字段（可后续扩展字段）
        await session.commit()


async def enhance_batch(
    session: AsyncSession,
    library_id: uuid.UUID,
    kind: str,
    file_ids: list[uuid.UUID] | None = None,
    chat_config_id: uuid.UUID | None = None,
    progress_cb=None,
) -> dict:
    """批量增强：kind ∈ {tag, describe, outline}。"""
    if kind not in ENHANCE_KINDS:
        raise BadRequestError(f"kind must be one of {ENHANCE_KINDS}")
    ai = await _get_chat_ai(session, chat_config_id)
    lib = await session.get(Library, library_id)
    if lib is None:
        raise BadRequestError("Library not found")

    stmt = select(File).where(File.library_id == library_id, File.missing.is_(False))
    if file_ids:
        stmt = stmt.where(File.id.in_(file_ids))
    files = (await session.execute(stmt)).scalars().all()
    total = len(files)

    for i, f in enumerate(files, start=1):
        try:
            await _enhance_file(session, lib, f, ai, kind, _ESCAPE_TEMPLATE[kind])
        except Exception as exc:  # 单个失败不阻断
            logger.warning("enhance_skip", file=f.path, kind=kind, error=str(exc))
        if progress_cb:
            progress_cb(i, total)

    return {"processed": total, "kind": kind}