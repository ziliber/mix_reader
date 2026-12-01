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

## 单用户鉴权（可选）

项目为单用户个人使用，**不提供**用户管理 / 注册 / 多租户。set配置 `AUTH_USERNAME` 与 `AUTH_PASSWORD`（两者都非空才启用）即开启 Basic Auth，保护 `/api` 全部接口（含 MCP、格式转换、AI）：

```bash
docker run -p 8100:8100 \
  -e AUTH_USERNAME=admin -e AUTH_PASSWORD=你的密码 \
  -v mix-data:/app/data mix-reader
```

- 未配置时：完全开放，适合纯本地信任环境。
- 配置后：前端会弹出登录框，鉴权通过才加载数据；图片 / 视频等媒体会内嵌凭证加载；MCP 客户端需在连接配置里带上凭证。
- 建议：公网访问务必叠加 **nginx / caddy 反代并启用 HTTPS**（应用层负责访问控制，TLS 交给反代）。

配置示例见 `.env.example` 与 `docker-compose.yml`。

## 模型助手（MCP）

阅读库内的 AI / 索引与「帮助 / 模型助手」页提供 MCP 接入（`/api/mcp`）与 Skill 下载（`/api/skill/zip`），模型助手仅可**检索**与**创建副本**，禁止删改原文件；非白名单主机连接会被拒绝（HTTP 421）。

## 规划文档

详见 `docs/DEVELOPMENT_PLAN.md`（选型、数据模型、副本机制、API、任务中心、MCP/Skill、Docker/CI、里程碑）。
