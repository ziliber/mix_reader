"""Basic Auth 中间件：单用户访问控制（个人使用，不支持用户管理/注册）。

- 仅保护 /api 前缀下的请求（含 /api/mcp、/api/skill/zip、/api/convert 等全部业务 API，
  以及 SPA 回退之外的 /api 静态内容）；
- 配置文件（env/AUTH_USERNAME + AUTH_PASSWORD）都设置才启用鉴权，任一为空则完全不拦截；
- 401 响应不携带 WWW-Authenticate 头，避免浏览器对 fetch 触发原生弹窗，改由前端登录框处理；
- 使用 hmac.compare_digest 做常数时间比较。
"""
from __future__ import annotations

import base64
import binascii
import hmac
from collections.abc import Callable

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse

from app.core.config import get_settings

# 受保护的前缀：这里放开 /api/health 以便负载均衡/健康检查免鉴权
_PROTECTED_PREFIX = "/api"
_PUBLIC_PATHS = {"/api/health", "/api/health/", "/docs", "/openapi.json", "/redoc"}


def _verify(credential: str, username: str, password: str) -> bool:
    """校验 Basic 凭证，常数时间比较。credential 为裸 base64。"""
    try:
        decoded = base64.b64decode(credential).decode("utf-8", "replace")
    except (binascii.Error, ValueError):
        return False
    user, sep, pwd = decoded.partition(":")
    if not sep:
        return False
    return hmac.compare_digest(user, username) and hmac.compare_digest(pwd, password)


class BasicAuthMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next: Callable):
        settings = get_settings()

        if not settings.auth_enabled:
            return await call_next(request)

        path = request.url.path
        # 放行公开路径与健康检查
        if path in _PUBLIC_PATHS or path.startswith("/api/health"):
            return await call_next(request)
        # 仅保护 /api 前缀；前端静态资源与 SPA 不鉴权（返回页面，登录后前端带凭证调 API）
        if not path.startswith(_PROTECTED_PREFIX):
            return await call_next(request)

        # CORS 预检（OPTIONS）放行
        if request.method == "OPTIONS":
            return await call_next(request)

        header = request.headers.get("authorization", "")
        scheme, _, token = header.partition(" ")
        if scheme.lower() == "basic" and _verify(
            token, settings.auth_username, settings.auth_password
        ):
            return await call_next(request)

        return JSONResponse(
            status_code=401,
            content={"detail": "未授权：请在右上角或顶部登录后访问"},
            # 不携带 WWW-Authenticate，避免浏览器原生 Basic 弹窗
        )