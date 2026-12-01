# Mix Reader · 综合阅读器

以目录为阅读库、以副本为唯一变更载体的小说 / 图片 / 视频 / 动图阅读与 AI 检索系统。前后端分离，单镜像交付。

## 技术栈

- 前端：Bun + Vite + React 19 + TypeScript + shadcn/ui(Tailwind 4) + TanStack Router/Query/Virtual + Video.js + react-easy-crop
- 后端：Python 3.13 + FastAPI + uv + SQLAlchemy/Alembic + LanceDB + fsspec
- 交付：Docker 单镜像（内置 ffmpeg），GitHub Actions 发布 Docker Hub / GHCR

## 本地开发

```bash
# 后端（默认 SQLite，首次 uv sync 会生成 uv.lock）
cd backend
uv sync
uv run uvicorn app.main:app --reload --port 8100

# 前端（另开终端，Vite 代理 /api /health /ready 到 :8100）
cd frontend
bun install
bun run dev
```

访问 `http://localhost:5173`（前端），API 文档 `http://localhost:8100/docs`，健康检查 `http://localhost:8100/health`。

> 端口默认 8100（本机 8000 已被其他服务占用）；如需调整，改 `backend/.env` 的 `PORT`、`frontend/vite.config.ts` 代理与 `docker/Dockerfile`、`docker-compose.yml`。

## 构建与运行（Docker）

```bash
docker build -f docker/Dockerfile -t mix-reader .
docker run -p 8100:8100 -v mix-data:/app/data mix-reader
```

## 规划文档

详见 `docs/DEVELOPMENT_PLAN.md`（选型、数据模型、副本机制、API、任务中心、MCP/Skill、Docker/CI、里程碑）。
