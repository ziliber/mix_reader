"""MCP Skill 下载包 API。"""
from __future__ import annotations

from fastapi import APIRouter, Request
from fastapi.responses import Response

from app.services.skill_bundle import build_skill_zip

router = APIRouter(prefix="/skill", tags=["skill"])


@router.get("/zip")
async def download_skill(request: Request):
    """下载 MCP Skill 包（SKILL.md + mcp-config.json + README.md），地址随请求动态生成。"""
    origin = f"{request.url.scheme}://{request.url.netloc}"
    data = build_skill_zip(origin)
    return Response(
        content=data,
        media_type="application/zip",
        headers={
            "Content-Disposition": 'attachment; filename="mix-reader-skill.zip"',
            "Content-Length": str(len(data)),
        },
    )