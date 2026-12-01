import asyncio
from contextlib import asynccontextmanager
from pathlib import Path

import structlog
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from app.api import api_router
from app.api.health import router as health_router
from app.core.config import get_settings
from app.core.errors import register_error_handlers
from app.core.logging import configure_logging
from app.core.migrate import run_migrations
from app.workers.runner import worker_loop

logger = structlog.get_logger()


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    configure_logging(settings.log_level)
    settings.data_dir_path.mkdir(parents=True, exist_ok=True)
    # 容器/全新 DB：启动时自动把 schema 迁移到 head，保证「启动即就绪」。
    run_migrations()
    # 种子预设提示词（幂等）
    from app.core.db import SessionLocal
    from app.services.ai_client import seed_default_prompts

    async with SessionLocal() as seed_session:
        await seed_default_prompts(seed_session)
    logger.info(
        "startup",
        app=settings.app_name,
        version=settings.app_version,
        database_url=settings.database_url,
    )
    stop = asyncio.Event()
    worker = asyncio.create_task(worker_loop(stop))
    try:
        yield
    finally:
        stop.set()
        worker.cancel()
    logger.info("shutdown")


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title=settings.app_name, lifespan=lifespan)

    register_error_handlers(app)

    # CORS：生产同域部署；开发期由 Vite dev server 代理 /api 到后端，故默认空来源。
    # 若需跨域访问（对外接口），在 .env 中显式配置 CORS_ORIGINS。
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins or [],
        allow_methods=["*"],
        allow_headers=["*"],
        allow_credentials=True,
        expose_headers=["Mcp-Session-Id"],
    )

    app.include_router(health_router)
    app.include_router(api_router, prefix="/api")

    # SPA 静态托管：前端编译产物置于 app/static，未知非 /api 路由回退到 index.html。
    static_dir = Path(__file__).resolve().parent / "static"
    index_html = static_dir / "index.html"
    if static_dir.exists() and index_html.exists():

        @app.get("/{full_path:path}", include_in_schema=False)
        async def spa(full_path: str):
            candidate = (static_dir / full_path).resolve()
            if full_path and candidate.exists() and candidate.is_file():
                return FileResponse(candidate)
            return FileResponse(index_html)

    return app


app = create_app()
