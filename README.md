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

## 自动构建与发布（GitHub Actions → Docker Hub / GHCR）

项目已内置 GitHub Actions 工作流，**push 即自动构建并推送多架构镜像**（`linux/amd64` + `linux/arm64`）：

| 触发时机 | 工作流 | 推送的镜像标签 |
|----------|--------|----------------|
| 推送到 `main` 分支 | `ci.yml` | `dev`、`<commit-sha>`（持续开发版） |
| 打版本标签 `v1.2.3` | `release.yml` | `1.2.3`、`1.2`、`latest`（`latest` 指向最近一次发布） |

> 标签语义：`dev` = main 最新开发构建；`latest` = 最近一个打了 tag 的稳定发布。

推送目标：**Docker Hub**（`docker.io/<你的用户名>/mix-reader`）+ **GHCR**（`ghcr.io/<你的github用户名>/mix-reader`）各一份。

### 首次配置（只需一次）

1. **建 Docker Hub 账号并创建 Access Token**：
   - 登录 https://hub.docker.com → 右上角头像 → **Account Settings → Security → New Access Token**（建议 `Read/Write/Delete` 权限，给该 token 起名如 `github-actions`）→ 复制生成的 token 串。

2. **在 GitHub 仓库设置两个 Secrets**（仓库页 → **Settings → Secrets and variables → Actions → New repository secret**）：
   - `DOCKERHUB_USERNAME` = 你的 Docker Hub 用户名
   - `DOCKERHUB_TOKEN` = 上一步创建的 Access Token

> GHCR 侧无需额外配置，`GITHUB_TOKEN` 由 GitHub 自动提供；若 GHCR 镜像首次被拉取时需要设为公开，可在 https://github.com/users/<你的用户名>/packages 里将包可见性改为 Public。

### 日常触发

```bash
git push origin main            # 自动构建并推送 latest
git tag v1.0.0 && git push --tags   # 自动构建并推送版本号镜像
```

拉取镜像运行：

```bash
docker pull docker.io/<你的用户名>/mix-reader:latest
docker run -p 8100:8100 -e AUTH_USERNAME=admin -e AUTH_PASSWORD=你的密码 -v mix-data:/app/data docker.io/<你的用户名>/mix-reader:latest
```

> 工作流定义见 `.github/workflows/ci.yml`（push 构建+推送）与 `release.yml`（tag 版本发布）。测试通过后若不想每次 push 都推送镜像，可把 `ci.yml` 的 `docker-push` job 移除。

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
