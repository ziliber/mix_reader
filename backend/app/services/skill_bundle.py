"""MCP Skill 下载包生成（规划 §9.2）。

随 /help 页下载的 zip 包含：
- SKILL.md：工具清单 + 调用示例 + 「禁止删除 / 只建副本」约束
- mcp-config.json：指向 <前端地址>/api/mcp
- README.md：连接方法、参数说明
zip 内地址一律用当前请求的 host 动态生成。
"""
from __future__ import annotations

import io
import json
import zipfile

import structlog

logger = structlog.get_logger()

SKILL_TOOLS = [
    ("search_novels", "keyword, tag, library_id, media_type, limit", "按关键字/标签/类型检索文件"),
    ("find_by_tag", "tag, limit", "按标签名检索文件"),
    ("get_file", "file_id", "获取单个文件信息"),
    ("list_copies", "root_file_id, kind, limit", "列出副本"),
    ("search_vector", "query, library_id, top_k", "向量检索片段（需先建索引）"),
    ("task_status", "task_id", "查询后台任务状态"),
    ("create_excerpt_copy", "file_id, text, title", "新建小说选段副本（只读源）"),
    ("create_edit_copy", "file_id, title, to", "新建格式编辑副本"),
    ("create_convert_copy", "file_id, preset", "新建转码副本并触发后台转换"),
    ("describe_file", "file_id, description", "写文件描述/剧情大纲（只写元数据）"),
    ("tag_copy", "target_type, target_id, tag_name", "为文件/副本打标签"),
]


def _sk_md(frontend_origin: str) -> str:
    lines = [
        "# mix-reader 模型助手（MCP Skill）",
        "",
        "本技能允许 AI 助手通过 MCP 协议连接混阅读库，仅可**检索**与**创建副本**，",
        "**严禁删除 / 移动 / 重命名 / 覆盖原文件、修改原文件内容或执行任意命令**。",
        "",
        "## 连接",
        f"- MCP 地址：`{frontend_origin}/api/mcp`",
        "- 传输：Streamable HTTP；若需 session，先 GET 建立会话再 POST。",
        "",
        "## 工具清单",
        "",
        "| 工具 | 参数 | 说明 |",
        "|---|---|---|",
    ]
    for name, params, desc in SKILL_TOOLS:
        lines.append(f"| `{name}` | `{params}` | {desc} |")
    lines += [
        "",
        "## 调用示例",
        "",
        "```json",
        '{"method": "tools/call", "params": {"name": "search_novels", "arguments": {"tag": "武侠"}}}',  # noqa: E501
        "",
        '{"method": "tools/call", "params": {"name": "create_excerpt_copy", "arguments": {"file_id": "<id>", "text": "选段内容"}}}',  # noqa: E501
        "```",
        "",
        "## 安全约束",
        "",
        "- 只读：检索不进跨库写入；",
        "- 写操作仅新建副本或写文件/副本元数据；",
        "- **不提供** delete / move / overwrite / rename / 执行任意命令。",
    ]
    return "\n".join(lines)


def _mcp_config(frontend_origin: str) -> dict:
    return {
        "mcpServers": {
            "mix-reader": {
                "type": "http",
                "url": f"{frontend_origin}/api/mcp",
            }
        }
    }


def _readme(frontend_origin: str) -> str:
    return (
        "# mix-reader MCP Skill\n\n"
        f"## 连接地址\n\n`{frontend_origin}/api/mcp`\n\n"
        "## 使用方式\n\n"
        "在支持 MCP 的客户端中导入 `mcp-config.json`，或直接把连接地址填入 "
        "MCP Server URL。随后即可调用 mix-reader 的工具检索阅读库、创建副本、"
        "打标签、查任务。\n\n"
        "## 工具一览\n\n"
        + "\n".join(f"- `{n}({p})`：{d}" for n, p, d in SKILL_TOOLS)
        + "\n\n## 安全\n\n只读检索 + 仅新建副本/写元数据。禁止删改原文件或执行任意命令。\n"
    )


def build_skill_zip(frontend_origin: str) -> bytes:
    """生成 Skill zip 的字节内容。"""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("SKILL.md", _sk_md(frontend_origin))
        z.writestr(
            "mcp-config.json",
            json.dumps(_mcp_config(frontend_origin), ensure_ascii=False, indent=2),
        )
        z.writestr("README.md", _readme(frontend_origin))
    logger.info("skill_zip_generated", origin=frontend_origin, tools=len(SKILL_TOOLS))
    return buf.getvalue()