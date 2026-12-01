"""M9：Basic Auth 单用户鉴权测试。

利用 get_settings() 单例直接改 auth 字段启用鉴权；每个测试结束后还原。
"""
import base64

import pytest

from app.core.config import get_settings
from app.core.db import SessionLocal


def _basic(u: str, p: str) -> str:
    raw = base64.b64encode(f"{u}:{p}".encode()).decode()
    return f"Basic {raw}"


async def _mk_file(tmp_path):
    from app.models.library import Library

    (tmp_path / "x.txt").write_text("内容", encoding="utf-8")
    async with SessionLocal() as session:
        lib = Library(name="auth-lib", root_uri=tmp_path.as_posix(), protocol="local")
        session.add(lib)
        await session.commit()
        await session.refresh(lib)
        return str(lib.id)


@pytest.mark.asyncio
async def test_auth_disabled_by_default(tmp_path):
    """未配置 AUTH_* → 鉴权不启用，API 正常访问。"""
    from httpx import ASGITransport, AsyncClient

    from app.main import app

    s = get_settings()
    orig_un, orig_pw = s.auth_username, s.auth_password
    s.auth_username, s.auth_password = "", ""
    try:
        lid = await _mk_file(tmp_path)
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
            r = await c.get(f"/api/libraries/{lid}")
            # 库详情接口 404 或 200；这里库存在，libraries 列表应 200
            r = await c.get("/api/libraries")
            assert r.status_code == 200
    finally:
        s.auth_username, s.auth_password = orig_un, orig_pw


@pytest.mark.asyncio
async def test_auth_enabled_blocks_and_allows(tmp_path):
    from httpx import ASGITransport, AsyncClient

    from app.main import app

    s = get_settings()
    orig_un, orig_pw = s.auth_username, s.auth_password
    s.auth_username, s.auth_password = "admin", "secret"
    try:
        await _mk_file(tmp_path)
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
            # 无凭证 → 401
            r = await c.get("/api/libraries")
            assert r.status_code == 401, r.status_code
            # 错误凭证 → 401
            r = await c.get("/api/libraries", headers={"Authorization": _basic("admin", "wrong")})
            assert r.status_code == 401
            # 正确凭证 → 200
            r = await c.get("/api/libraries", headers={"Authorization": _basic("admin", "secret")})
            assert r.status_code == 200
            # health 免鉴权
            r = await c.get("/api/health")
            assert r.status_code == 200
    finally:
        s.auth_username, s.auth_password = orig_un, orig_pw


@pytest.mark.asyncio
async def test_auth_still_serves_spa(tmp_path):
    """鉴权启用时，静态 SPA 仍可访问（登录页由前端渲染），仅 /api 需凭证。"""
    from httpx import ASGITransport, AsyncClient

    from app.core.config import get_settings as gs
    from app.main import app

    s = gs()
    orig_un, orig_pw = s.auth_username, s.auth_password
    s.auth_username, s.auth_password = "admin", "secret"
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
            # / 是 SPA 首页，不走 /api，不鉴权（若无 static 则 404，但不 401）
            r = await c.get("/")
            assert r.status_code != 401
    finally:
        s.auth_username, s.auth_password = orig_un, orig_pw