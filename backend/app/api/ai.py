"""AI 配置 / 提示词 / 索引配置 / 检索 / 问答 / 批量增强 API。"""
from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_db
from app.core.errors import BadRequestError, ConflictError, NotFoundError
from app.models.ai import AIConfig, IndexConfig, PromptTemplate
from app.repositories import ai_repo
from app.schemas.ai import (
    AIConfigIn,
    AIConfigOut,
    AIConfigUpdate,
    IndexChunkHit,
    IndexConfigIn,
    IndexConfigOut,
    IndexConfigUpdate,
    PromptTemplateIn,
    PromptTemplateOut,
    PromptTemplateUpdate,
    SearchOut,
)
from app.services import rag


class AskRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    selection: str | None = Field(default=None, max_length=50000)
    chat_config_id: uuid.UUID | None = None


class AskResult(BaseModel):
    answer: str


class EnhanceRequest(BaseModel):
    kind: str
    file_ids: list[uuid.UUID] = []
    config_id: uuid.UUID | None = None


router = APIRouter(tags=["ai"])


async def _get_ai(session: AsyncSession, cid: uuid.UUID) -> AIConfig:
    ai = await ai_repo.ai_config_get(session, cid)
    if ai is None:
        raise NotFoundError("AI config not found")
    return ai


async def _out(ai: AIConfig) -> AIConfigOut:
    return AIConfigOut.model_validate(ai).model_copy(
        update={"has_api_key": bool(ai.api_key_ref)}
    )


# ---------- AI Config ----------
@router.get("/ai/configs", response_model=list[AIConfigOut])
async def list_ai_configs(session: AsyncSession = Depends(get_db)):
    return [await _out(ai) for ai in await ai_repo.ai_config_list(session)]


@router.post("/ai/configs", response_model=AIConfigOut, status_code=201)
async def create_ai_config(payload: AIConfigIn, session: AsyncSession = Depends(get_db)):
    purpose_label = {"chat": "对话模型", "embedding": "向量模型"}.get(
        payload.purpose, payload.purpose
    )
    ai = AIConfig(
        name=payload.name or purpose_label,
        base_url=payload.base_url,
        api_key_ref=payload.api_key,
        model=payload.model,
        params=payload.params,
        purpose=payload.purpose,
    )
    session.add(ai)
    await session.commit()
    await session.refresh(ai)
    return await _out(ai)


class ModelsRequest(BaseModel):
    """通过 OpenAI 兼容 /models 端点拉取可用模型列表。"""

    base_url: str = Field(min_length=1, max_length=500)
    api_key: str | None = Field(default=None, max_length=500)


@router.post("/ai/models", response_model=dict)
async def list_models(payload: ModelsRequest, session: AsyncSession = Depends(get_db)):
    """一键获取模型列表（拨号到 base_url/models）。"""
    from app.services import ai_client

    client = ai_client.build_client_from_conn(
        base_url=payload.base_url, api_key=payload.api_key
    )
    try:
        resp = await client.models.list()
    except Exception as exc:  # noqa: BLE001 - 网络/凭据错误统一转 400 提示
        raise BadRequestError(f"获取模型列表失败：{exc}") from exc
    finally:
        await client.close()
    ids = sorted({str(m.id) for m in (getattr(resp, "data", None) or [])})
    return {"models": ids}


@router.patch("/ai/configs/{cfg_id}", response_model=AIConfigOut)
async def update_ai_config(
    cfg_id: uuid.UUID, payload: AIConfigUpdate, session: AsyncSession = Depends(get_db)
):
    ai = await _get_ai(session, cfg_id)
    data = payload.model_dump(exclude_unset=True)
    # api_key 是独立覆盖字段，直接写入 api_key_ref
    if "api_key" in data:
        ai.api_key_ref = data.pop("api_key")
    for k, v in data.items():
        setattr(ai, k, v)
    await session.commit()
    await session.refresh(ai)
    return await _out(ai)


@router.delete("/ai/configs/{cfg_id}", status_code=204)
async def delete_ai_config(cfg_id: uuid.UUID, session: AsyncSession = Depends(get_db)):
    ai = await _get_ai(session, cfg_id)
    await session.delete(ai)
    await session.commit()


# ---------- Prompt Template ----------
@router.get("/ai/prompts", response_model=list[PromptTemplateOut])
async def list_prompts(session: AsyncSession = Depends(get_db)):
    return [PromptTemplateOut.model_validate(p) for p in await ai_repo.prompt_list(session)]


@router.post("/ai/prompts", response_model=PromptTemplateOut, status_code=201)
async def create_prompt(payload: PromptTemplateIn, session: AsyncSession = Depends(get_db)):
    if await ai_repo.prompt_get(session, payload.key) is not None:
        raise ConflictError("Prompt key already exists")
    p = PromptTemplate(key=payload.key, content=payload.content, description=payload.description)
    session.add(p)
    await session.commit()
    await session.refresh(p)
    return PromptTemplateOut.model_validate(p)


@router.patch("/ai/prompts/{key}", response_model=PromptTemplateOut)
async def update_prompt(
    key: str, payload: PromptTemplateUpdate, session: AsyncSession = Depends(get_db)
):
    p = await ai_repo.prompt_get(session, key)
    if p is None:
        raise NotFoundError("Prompt not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(p, k, v)
    await session.commit()
    await session.refresh(p)
    return PromptTemplateOut.model_validate(p)


@router.delete("/ai/prompts/{key}", status_code=204)
async def delete_prompt(key: str, session: AsyncSession = Depends(get_db)):
    p = await ai_repo.prompt_get(session, key)
    if p is None:
        raise NotFoundError("Prompt not found")
    await session.delete(p)
    await session.commit()


# ---------- Index Config ----------
@router.get("/index/config", response_model=IndexConfigOut | None)
async def get_index_config(
    library_id: uuid.UUID, session: AsyncSession = Depends(get_db)
):
    return await ai_repo.index_config_get(session, library_id)


@router.post("/index/config", response_model=IndexConfigOut, status_code=201)
async def create_index_config(payload: IndexConfigIn, session: AsyncSession = Depends(get_db)):
    if await ai_repo.index_config_get(session, payload.library_id) is not None:
        raise ConflictError("Index config already exists for this library")
    ic = IndexConfig(**payload.model_dump())
    session.add(ic)
    await session.commit()
    await session.refresh(ic)
    return IndexConfigOut.model_validate(ic)


@router.patch("/index/config/{cfg_id}", response_model=IndexConfigOut)
async def update_index_config(
    cfg_id: uuid.UUID, payload: IndexConfigUpdate, session: AsyncSession = Depends(get_db)
):
    ic = await session.get(IndexConfig, cfg_id)
    if ic is None:
        raise NotFoundError("Index config not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(ic, k, v)
    await session.commit()
    await session.refresh(ic)
    return IndexConfigOut.model_validate(ic)


@router.post("/index/build", status_code=202)
async def build_index(
    library_id: uuid.UUID,
    session: AsyncSession = Depends(get_db),
):
    """创建建索引任务（复用任务中心，支持暂停/继续/重试）。"""
    from app.models.task import Task

    if await ai_repo.index_config_get(session, library_id) is None:
        raise BadRequestError("该阅读库尚未配置索引，请先配置")
    t = Task(type="index_library", payload={"library_id": str(library_id)})
    session.add(t)
    await session.commit()
    await session.refresh(t)
    return {"task_id": str(t.id), "status": t.status}


# ---------- 检索 ----------
@router.get("/index/search", response_model=SearchOut)
async def search(
    library_id: uuid.UUID,
    q: str = Query(min_length=1, max_length=1000),
    top_k: int = Query(8, ge=1, le=50),
    session: AsyncSession = Depends(get_db),
):
    hits = await rag.search_library(session, library_id, q, top_k=top_k)
    return SearchOut(
        query=q,
        hits=[
            IndexChunkHit(
                file_id=uuid.UUID(h["file_id"]) if h.get("file_id") else None,
                copy_id=uuid.UUID(h["copy_id"]) if h.get("copy_id") else None,
                title=h.get("title", ""),
                text=h.get("text", ""),
                chunk_index=int(h.get("chunk_index", 0)),
                score=float(h.get("_distance", 0.0)),
            )
            for h in hits
        ],
    )


# ---------- 小说提问 ----------
@router.post("/novels/{file_id}/ask", response_model=AskResult)
async def ask_novel(
    file_id: uuid.UUID, payload: AskRequest, session: AsyncSession = Depends(get_db)
):
    answer = await rag.ask_novel(
        session, file_id, payload.question, selection=payload.selection,
        chat_config_id=payload.chat_config_id,
    )
    return AskResult(answer=answer)


# ---------- 批量增强 ----------
@router.post("/ai/enhance", status_code=202)
async def enhance(
    library_id: uuid.UUID, payload: EnhanceRequest, session: AsyncSession = Depends(get_db)
):
    from app.models.task import Task
    from app.services.enhance import ENHANCE_KINDS

    if payload.kind not in ENHANCE_KINDS:
        raise BadRequestError(f"kind must be one of {ENHANCE_KINDS}")
    t = Task(
        type="enhance_library",
        payload={
            "library_id": str(library_id),
            "kind": payload.kind,
            "file_ids": [str(f) for f in payload.file_ids],
            "config_id": str(payload.config_id) if payload.config_id else None,
        },
    )
    session.add(t)
    await session.commit()
    await session.refresh(t)
    return {"task_id": str(t.id), "status": t.status, "kind": payload.kind}