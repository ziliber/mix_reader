"""RAG 问答与向量检索。"""
from __future__ import annotations

import uuid

import structlog
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import BadRequestError
from app.models.ai import AIConfig
from app.models.library import Library
from app.repositories import ai_repo
from app.services import vector_store
from app.services.ai_client import build_client, format_prompt

logger = structlog.get_logger()


async def embed_text(ai: AIConfig, text: str) -> list[float]:
    client = build_client(ai)
    resp = await client.embeddings.create(model=ai.model, input=text)
    return resp.data[0].embedding


async def search_library(
    session: AsyncSession,
    library_id: uuid.UUID,
    query: str,
    top_k: int = 8,
    tag_filter: str | None = None,
) -> list[dict]:
    """向量检索，返回命中片段（含可跳转定位）。"""
    ic = await ai_repo.index_config_get(session, library_id)
    if ic is None or ic.embedding_config_id is None:
        raise BadRequestError("该阅读库尚未建立索引")
    ai = await session.get(AIConfig, ic.embedding_config_id)
    if ai is None:
        raise BadRequestError("未配置 embedding 模型")

    vector = await embed_text(ai, query)
    hits = vector_store.search_vectors(library_id, vector, top_k=top_k)
    # 不向前端泄露原始向量
    for h in hits:
        h.pop("vector", None)
        h.pop("id", None)
    return hits


async def ask_text(
    session: AsyncSession,
    file_id: uuid.UUID,
    question: str,
    selection: str | None = None,
    chat_config_id: uuid.UUID | None = None,
) -> str:
    """文本内提问：带入全文或选中文字；超过窗口上限时分块召回。"""
    from app.models.file import File
    from app.services.content import load_text_content

    file = await session.get(File, file_id)
    if file is None:
        raise BadRequestError("文件不存在")
    lib_id = file.library_id

    # 取 chat 配置（优先显式指定，否则取最近配置的 chat 模型）
    if chat_config_id:
        ai = await session.get(AIConfig, chat_config_id)
    else:
        ai = await ai_repo.ai_config_get_by_purpose(session, "chat")
    if ai is None:
        raise BadRequestError("尚未配置对话模型（chat）")

    # 取提示词模板
    prompt = await ai_repo.prompt_get(session, "ask_text")
    template = prompt.content if prompt else (
        "基于下方原文回答：\n{context}\n\n问题：{question}")

    # 构建 context：优先选中文字，否则全文（若过大则检索召回）
    if selection:
        context = selection
    else:
        lib = await session.get(Library, lib_id)
        if file.media_type != "text":
            raise BadRequestError("只有文本支持提问")
        text = "\n".join(load_text_content(lib, file, simplify=True).paragraphs)
        # 简化窗口判断：超 20000 字符走检索（有索引则召回，无则截断）
        if len(text) > 20000:
            try:
                hits = await search_library(session, lib_id, question, top_k=5)
                context = "\n\n".join(h["text"] for h in hits).strip()
            except BadRequestError:
                context = text[:18000]
        else:
            context = text

    user_msg = format_prompt(template, context=context, question=question)
    client = build_client(ai)
    resp = await client.chat.completions.create(
        model=ai.model,
        messages=[
            {
                "role": "system",
                "content": "你是一位熟悉中文文学的阅读助手，回答准确、简洁、有理有据。",
            },
            {"role": "user", "content": user_msg},
        ],
        temperature=float(ai.params.get("temperature", 0.5)),
    )
    return resp.choices[0].message.content or ""