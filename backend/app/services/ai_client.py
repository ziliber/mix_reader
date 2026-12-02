"""AI 服务：OpenAI 兼容客户端工厂 + 默认提示词种子。"""
from __future__ import annotations

import structlog
from openai import AsyncOpenAI
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import BadRequestError
from app.models.ai import AIConfig, PromptTemplate
from app.repositories import ai_repo

logger = structlog.get_logger()

# 默认预设提示词（用户可在设置中修改，key 唯一）
DEFAULT_PROMPTS: dict[str, tuple[str, str]] = {
    "tag_file": (
        "为下面这部小说生成 3-8 个简洁的标签。"
        "只输出标签本身，用中文逗号分隔，不要序号和额外说明。"
        "\n\n小说标题：{title}\n小说内容（节选）：\n{text}",
        "为小说自动生成标签",
    ),
    "describe_file": (
        "用 3-5 句中文概括下面这部小说的内容与特色。直接输出描述，不要前缀。"
        "\n\n小说标题：{title}\n小说内容（节选）：\n{text}",
        "为小说自动生成描述",
    ),
    "outline_file": (
        "为下面这部小说生成一份剧情大纲：包含主要人物、核心冲突、大致剧情走向。分点输出。"
        "\n\n小说标题：{title}\n小说内容（节选）：\n{text}",
        "为小说自动生成剧情大纲",
    ),
    "ask_novel": (
        "你是阅读助手。请基于提供的原文内容回答用户问题。若原文不足以回答，请如实说明。"
        "\n\n原文（可能被截断）：\n{context}\n\n用户问题：{question}",
        "小说内提问（带入全文或选中文字）",
    ),
}


async def seed_default_prompts(session: AsyncSession) -> None:
    """启动时确保预设提示词存在（用户自定义不会被覆盖）。"""
    for key, (content, desc) in DEFAULT_PROMPTS.items():
        if await ai_repo.prompt_get(session, key) is None:
            session.add(PromptTemplate(key=key, content=content, description=desc))
    await session.commit()


def build_client(ai: AIConfig) -> AsyncOpenAI:
    """根据配置构建 OpenAI 兼容异步客户端。"""
    if not ai.base_url:
        raise BadRequestError("AI base_url 未配置")
    kwargs: dict = {
        "base_url": ai.base_url,
        "api_key": ai.api_key_ref or "EMPTY",
        # 显式配置超时与重试（避免 SDK 默认 10 分钟超时拖垮在线用户）
        "timeout": float(ai.params.get("timeout", 30.0)),
        "max_retries": int(ai.params.get("max_retries", 3)),
    }
    return AsyncOpenAI(**kwargs)


def build_client_from_conn(*, base_url: str, api_key: str | None) -> AsyncOpenAI:
    """按临时连接参数（未落库）构建客户端，用于『获取模型列表』探测。"""
    if not base_url:
        raise BadRequestError("Base URL 未配置")
    return AsyncOpenAI(
        base_url=base_url,
        api_key=api_key or "EMPTY",
        timeout=20.0,
        max_retries=1,
    )


def format_prompt(template: str, **kwargs: object) -> str:
    """把 {placeholder} 填充为实际文本，缺失占位符保留为空字符串。"""
    try:
        return template.format(**kwargs)
    except (KeyError, IndexError) as exc:  # 提示词中用户删除了某占位符
        logger.warning("prompt_format_partial", error=str(exc), template=template[:80])
        # 逐个替换，缺失的变量置空
        result = template
        for k, v in kwargs.items():
            result = result.replace("{" + k + "}", str(v))
        # 清除残留的未知占位符，避免 format 报错
        import re

        return re.sub(r"\{[a-zA-Z_0-9]+\}", "", result)