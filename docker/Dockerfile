# 单镜像：后端依赖 + 前端编译产物 + ffmpeg，最终镜像仅含运行所需。

# ---- 后端依赖层（uv 官方最佳实践）----
FROM ghcr.io/astral-sh/uv:python3.13-trixie-slim AS backend-builder
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=0 \
    UV_NO_DEV=1
WORKDIR /app
# 先只挂载 lockfile/pyproject 安装依赖，最大化利用缓存层。
RUN --mount=type=cache,target=/root/.cache/uv \
    --mount=type=bind,source=backend/uv.lock,target=uv.lock \
    --mount=type=bind,source=backend/pyproject.toml,target=pyproject.toml \
    uv sync --frozen --no-install-project

# ---- 前端构建层 ----
FROM oven/bun:1.4-alpine AS frontend-builder
WORKDIR /web
COPY frontend/package.json frontend/bun.lock* ./
RUN bun install --frozen-lockfile --registry https://registry.npmmirror.com
COPY frontend .
RUN bun run build

# ---- 运行时层 ----
FROM python:3.13-slim-trixie
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=backend-builder /app/.venv /app/.venv
COPY backend/app /app/app
COPY backend/migrations /app/migrations
COPY --from=frontend-builder /web/dist /app/app/static
ENV PATH="/app/.venv/bin:$PATH" \
    PYTHONUNBUFFERED=1 \
    DATA_DIR=/app/data
EXPOSE 8100
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
    CMD curl -fsS http://localhost:8100/health || exit 1
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8100"]
