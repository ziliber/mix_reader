# 综合阅读器 · 开发规划

- 版本：v1.0
- 日期：2026-12-01
- 状态：待评审（Phase 0 需求澄清与技术选型已完成）
- 仓库：`C:/code/mix_reader`（当前为空目录，尚未 `git init`）

---

## 一、项目范围与核心设计原则

### 1.1 一句话定位

以**目录为阅读库**、以**副本为唯一变更载体**的多媒体（小说 / 图片 / 视频 / 动图）本地阅读与 AI 检索系统，前后端分离、单镜像交付，并通过 MCP + Skill 向模型助手开放全部只读与"新建副本"能力。

### 1.2 六条不可违背的设计原则

| 编号 | 原则 | 落地含义 |
|---|---|---|
| P1 | **原文件不可变** | 任何裁剪、旋转、AB 循环、选段、改名、打标、繁简转换都不写回原文件 |
| P2 | **一切修改皆为副本** | 变更以「参数 + 元数据」形式落库；副本可再生成副本，形成链 |
| P3 | **参数与产物分离** | 可在播放/渲染时实时应用的修改（裁剪/倍速/选段）只存参数；必须落盘的产物（转码）单独管理并显式标注 |
| P4 | **任务可恢复** | 所有耗时操作进入任务表，带进度、阶段、错误、重试、暂停/继续、租约 |
| P5 | **URL 即状态** | 分屏布局、打开文件、选中副本、筛选条件全部进 URL search params |
| P6 | **助手只读 + 建副本** | MCP/Skill 开放检索与创建副本，禁止删除、禁止覆盖原文件、禁止移动 |

---

## 二、最终技术选型（已确认）

### 2.1 前端

| 领域 | 选型 | 版本 | 说明 |
|---|---|---|---|
| 包管理 / 脚本 | Bun | 1.4.x | `bun install` / `bun run`；Windows 原生可用，若遇原生 addon 问题回退 pnpm |
| 构建 | Vite | 最新 | Bun 只做包管理，构建仍交给 Vite（插件生态） |
| 框架 / 语言 | React 19 + TypeScript | 最新 | 严格 `strict` 模式 |
| UI | **shadcn/ui**（Tailwind 4 + Base UI） | CLI 最新 | 源码进仓库，定制分屏/裁剪/右键菜单最自由；已确认替换 Chakra UI |
| 路由 | @tanstack/react-router | 1.170.x | `validateSearch` + search middlewares 承载 P5 |
| 表单 | @tanstack/react-form | 1.33.x | 副本参数编辑、配置表单 |
| 表格 | @tanstack/react-table | 9.x | v9 为破坏性升级，按需注册 feature |
| 虚拟滚动（列表/表格） | @tanstack/react-virtual | 3.14.x | 文件列表 |
| 虚拟滚动（小说正文） | react-virtuoso | 4.18.x | 变高段落、滚动位置恢复 |
| 视频 | video.js 10 + @videojs/react | 10.7.x | **v10 无插件系统**：AB 循环自写 hook、裁剪用覆盖层 + 归一化参数，已确认 |
| 图片 / 视频裁剪 | react-easy-crop | 6.2.x | 输出 croppedAreaPixels / 百分比；已确认替换 Jimp |
| docx 渲染 | docx-preview | 最新 | 前端直接打开 docx（Q4）；后端 python-docx 仅提取文本用于索引 |
| 分屏拖拽 | react-resizable-panels | 最新 | 面板比例持久化到 URL |
| 服务端状态 | @tanstack/react-query | 5.x | API 缓存、重试、5xx 退避 |
| 客户端状态 | zustand | 最新 | 仅 UI 瞬态（菜单开关、抽屉） |
| 类型生成 | openapi-typescript | 最新 | 从后端 OpenAPI 生成前端类型 |

### 2.2 后端

| 领域 | 选型 | 版本 | 说明 |
|---|---|---|---|
| 运行时 / 框架 | Python 3.13 + FastAPI | 最新 | 保留原方案 |
| 包管理 | uv | 0.13.x | 保留原方案；Docker 按官方多阶段最佳实践 |
| ORM / 迁移 | SQLAlchemy 2.x + Alembic | 最新 | 保留原方案，所有变更走迁移 |
| 向量库 | LanceDB | 0.42.x | 只存向量、过滤字段、业务 ID；元数据归 SQLAlchemy |
| 文件抽象 | fsspec + smbprotocol + webdav4[fsspec] | 最新 | 本地 / SMB / WebDAV 统一接口 |
| 本地变更监听 | watchdog | 7.x | 仅本地即时触发；远程统一轮询 |
| 文档解析 | python-docx（docx 提取文本）；txt/md 直读；**.doc 不支持** | — | 前端 docx-preview 渲染，详见 §8.4 |
| 繁简转换 | opencc-python-reimplemented | 0.1.7 | 质量最好；需验证 3.13 兼容性，失败回退 zhconv |
| 后台任务 | **自研任务表 + asyncio worker** | — | Celery/ARQ/Taskiq 均不满足"SQLite 默认 + 细粒度进度 + 暂停/重试 + 不强制 Redis" |
| AI / Embedding | openai SDK（AsyncOpenAI） | 3.x | 用 SDK 自带重试 + `asyncio.Semaphore`，避免 tenacity 叠加 429 |
| MCP | `mcp` SDK v2（FastMCP）+ Streamable HTTP | 2.3.x | Mount 到 FastAPI 的 `/api/mcp` |
| 日志 / 配置 | structlog + pydantic-settings | 最新 | 结构化 JSON 日志 + 启动期配置校验 |
| 测试 | pytest + pytest-asyncio + httpx | 最新 | 集成测试用临时 SQLite |

### 2.3 相对原始需求的变更摘要

| 原方案 | 处置 | 原因 |
|---|---|---|
| Chakra UI | → shadcn/ui | v3 重写级破坏变更 + 运行时 CSS-in-JS；本项目自定义交互重 |
| Jimp | → react-easy-crop | 235KB + 32 依赖、无交互手柄；副本只存参数 |
| Video.js + 插件 | → v10 + 自实现 | v10 移除插件系统；abloop / crop 插件只支持 v8 |
| Celery 等队列 | → 自研任务表 | 逐条命中需求 |
| watchdog 全协议 | → 仅本地；远程 fsspec 轮询 | SMB/WebDAV 无原生事件 |
| hanziconv / zhconv | → opencc | 词库质量与维护状态 |

### 2.4 工具链说明（context7）

当前会话**未挂载 context7 MCP**，MCP 配置文件为空。本次选型改用官方文档与包 registry 检索完成（uv Docker 指南、TanStack 文档、Video.js 迁移指南、MCP Python SDK 文档等）。如需在后续实现中严格使用 context7，请先在 MCP 配置中接入其服务并授权；否则将继续以官方文档为准。

---

## 三、仓库与代码结构

```
mix_reader/
├── .github/workflows/        # ci.yml / release.yml
├── frontend/
│   ├── src/
│   │   ├── routes/           # TanStack Router file-based routes
│   │   ├── components/ui/    # shadcn/ui 生成物
│   │   ├── features/         # library / reader / copy / task / ai / mcp-help
│   │   ├── hooks/            # useVirtualList / useSplitPanels / useCopyEditor ...
│   │   ├── lib/api.ts        # 类型化 fetch 封装（由 OpenAPI 生成）
│   │   └── stores/           # zustand
│   ├── package.json
│   └── vite.config.ts
├── backend/
│   ├── app/
│   │   ├── main.py           # FastAPI + 静态托管 + MCP mount
│   │   ├── api/              # 控制器：仅解析请求 / 调用服务 / 格式化响应
│   │   ├── services/         # 业务逻辑，不依赖 HTTP 类型
│   │   ├── repositories/     # SQLAlchemy / LanceDB 访问
│   │   ├── models/           # ORM 模型
│   │   ├── schemas/          # Pydantic DTO
│   │   ├── workers/          # asyncio worker + 各任务处理器
│   │   ├── core/             # config / errors / logging / deps
│   │   └── mcp/              # MCP 工具注册（只读 + 建副本）
│   ├── migrations/           # Alembic
│   ├── pyproject.toml
│   └── uv.lock
├── docker/Dockerfile         # 单镜像多阶段构建
├── docs/                     # 本文档 + API 指南 + MCP/Skill 帮助
├── docker-compose.yml
└── .gitignore                # .venv / .env / node_modules / dist
```

**单镜像策略**：Stage 1 用 Bun 构建前端；Stage 2 用官方 uv 镜像装依赖；Stage 3 把前端 `dist` COPY 到后端 `app/static`，FastAPI 托管静态资源并将未知路由回退到 `index.html`。所有 API 挂在 `/api/*` 前缀下，因此前端可用任意客户端路由而不冲突。

---

## 四、数据模型（核心）

### 4.1 表清单

| 表 | 关键字段 | 用途 |
|---|---|---|
| `library` | id, name, root_uri, protocol, credentials_ref, sync_policy, last_synced_at, status | 阅读库（本地 / SMB / WebDAV） |
| `file` | id, library_id, path, name, media_type, size, mtime, content_hash, description, favorite | 原始文件，原文件不可变（name 仅展示名；path 物理路径） |
| `copy` | id, source_type, source_id, kind, title, description, params(JSON), artifact_path, favorite | **副本核心表**，见 §4.2 |
| `tag` | id, name, color | 标签 |
| `tagging` | target_type, target_id, tag_id | file / copy 共用打标 |
| `collection` | id, name, description | 收藏集合 |
| `collection_item` | collection_id, target_type, target_id | 集合内条目 |
| `history` | id, target_type, target_id, position, visited_at | 阅读历史（默认保留 20，可配置） |
| `task` | id, type, payload, status, stage, progress, error, attempt, max_attempts, cancel_requested, pause_requested, lease_owner, lease_expires_at | 后台任务，见 §7 |
| `ai_config` | id, name, base_url, api_key_ref, model, params(JSON), purpose | OpenAI 兼容接口配置 |
| `prompt_template` | id, key, content, description | 预设提示词（可改） |
| `index_config` | id, library_id, embedding_config_id, chunk_size, chunk_overlap, status | 索引参数 |
| `setting` | key, value | 用户配置（历史条数、默认预设等） |
| `file_meta` | file_id/copy_id, key, value | 描述、大纲、自定义信息（裁剪/旋转/播放区间亦可落此） |

> 约束：`(source_type, source_id, kind, title)` 不唯一（允许多个同名副本）；`copy.source_type ∈ {file, copy}`，通过递归解析支持"基于副本创建副本"。

### 4.2 副本机制详解（P1/P2 的落地点）

```
                 ┌──────────────┐
                 │ file (原件)   │  ← 永不修改
                 └──────┬───────┘
          ┌─────────────┼─────────────┐
          ▼             ▼             ▼
   copy(选段)     copy(图片裁剪)   copy(视频AB+裁剪)
          │
          └──▶ copy(基于副本再建副本)   ← source_type='copy'
```

**副本种类与参数结构（存 `copy.params` JSON）**

| kind | 适用媒体 | params 示例 | 是否需产物 |
|---|---|---|---|
| `novel_excerpt` | 小说 | `{ "text": "...", "start_offset": 1200, "end_offset": 3400, "source_sha256": "..." }` | 否 |
| `novel_format` | 小说 | `{ "to": "txt\|md", "preset": "..." }` + `artifact_path` | **是**（放原目录，文件名加标识） |
| `image_edit` | 图片 | `{ "crop": {x,y,w,h}, "rotation": 90, "zoom": 1.4, "flip_h": false }` | 否（实时渲染） |
| `video_edit` | 视频 | `{ "ab": {a,b,enabled}, "playback_rate": 1.25, "crop": {x,y,w,h}, "muted": true }` | 否（实时渲染） |
| `format_convert` | 视频/图片/音频 | `{ "from": "mov", "to": "mp4", "codec": "h265", "crf": 28, "preset": "medium" }` + `artifact_path` | **是**（放原目录，文件名加标识） |

**关键行为约定**

1. 打开文件/图片/视频时，前端先查该 file 的副本列表；有副本则在文件名后显示上标数字（如 `novel.txt²`），并在阅读器侧栏列出可切换的副本。
2. 副本详情以只读参数渲染：视频 AB/倍速/裁剪在播放时应用；图片裁剪/旋转用 CSS transform 实时呈现；小说选段按 offset 高亮/截取。
3. 副本可打 tag、收藏、加入集合、被索引（`index_config` 可指定是否包含副本）、被 AI 处理。
4. 基于副本建副本时，新副本记录 `source_type='copy', source_id=<parent>`，渲染时沿链合并参数（子副本参数覆盖父副本），避免参数复制漂移。
5. 副本删除仅删除元数据与参数；关联的产物文件按用户选择保留或删除（默认保留原产物）。
6. 原文件被同步删除/移动时，副本保留并标记 `orphaned`，不级联丢失。
7. **格式转换产物落盘（Q1）**：产物写入原文件所在目录，文件名加标识（如 `movie.mp4` → `movie.h265.mp4`），新增不覆盖，经 `copy.artifact_path` 关联副本。

**小说选段的存储取舍**：同时存 `text` 与 `offset` + `source_sha256`。渲染优先用 `text`（抗原文变动）；检索用 offset 定位上下文。这样"选段副本可被索引"无需依赖原文件当前状态。

### 4.3 DB 选型

- 默认 SQLite（WAL 模式，单 worker 写）；通过 `DATABASE_URL` 切换到 PostgreSQL（worker 用 `FOR UPDATE SKIP LOCKED` 领取任务）。
- SQLAlchemy 为唯一元数据真源；LanceDB 按 `library_id` 分表/分区，仅存向量 + 过滤字段 + `file_id/copy_id`。

---

## 五、后端分层与 API 契约

### 5.1 分层

`api/*`（控制器，只做校验与编排）→ `services/*`（业务规则、事务）→ `repositories/*`（SQLAlchemy / LanceDB）。服务层不得导入 FastAPI 类型；跨库写入（关系库 + LanceDB）先提交关系库，再 upsert 向量，失败入任务表重试。

### 5.2 API 分组（全部 `/api` 前缀，OpenAPI 在 `/docs`）

| 前缀 | 主要端点 | 说明 |
|---|---|---|
| `/api/libraries` | GET/POST/PATCH/DELETE、`/sync`、`/browse` | 库的增删改查、手动/自动同步、目录浏览 |
| `/api/files` | GET/list、GET/{id}、PATCH（改名/移动/描述）、DELETE、预览/缩略图/流 | 支持 tag、媒体类型、关键字筛选 |
| `/api/copies` | POST、GET/list、GET/{id}、PATCH、DELETE、按副本渲染 | 创建/查询副本；参数 JSON 校验 |
| `/api/tags` `/api/collections` `/api/favorites` | CRUD + 关联 | 打标、集合、收藏 |
| `/api/history` | GET、POST、DELETE | 阅读历史 |
| `/api/tasks` | POST、GET/list、GET/{id}（进度）、`/pause`、`/resume`、`/retry`、`/cancel` | 任务中心 |
| `/api/index` | 配置 CRUD、`/build`、`/status`、检索 | RAG 索引与召回 |
| `/api/ai` | 配置 CRUD、`/chat`、`/tag`、`/describe`、`/outline` | 大模型能力 |
| `/api/convert` | `/presets`、`/formats`、`/detect-ffmpeg`、`/download-ffmpeg` | 格式转换与 ffmpeg 管理 |
| `/api/config` | GET/PUT | 全局设置 |
| `/api/mcp` | Streamable HTTP（端点 `/api/mcp`） | 对外 MCP，详见 §9 |
| `/health` `/ready` | GET | 健康检查 |

**错误契约**：统一 `{ "code": "...", "message": "...", "detail": {...} }`，绝不返回堆栈；4xx 不重试、5xx 前端最多重试 3 次。

---

## 六、前端架构

- **路由约定**：`/library/$libraryId`（文件列表）、`/reader/$fileId`（阅读器）、`/split`（分屏）、`/settings`、`/help`。
  - 分屏示例：`/split?panels=[{"id":"a","type":"novel","fileId":"f1","copyId":null},{"id":"b","type":"video","fileId":"f2","copyId":"c3"}]&sizes=[55,45]`
  - 使用 `validateSearch`（Zod）校验，`retainSearchParams` 跨路由保留上下文，`stripSearchParams` 去掉默认值。
- **自定义 hooks**（统一封装，禁止在组件内重复实现）：
  - `useVirtualList(fileId)`：正文/列表虚拟滚动 + 滚动位置持久化
  - `useSplitPanels()`：面板增删、尺寸拖拽、URL 同步
  - `useCopyEditor(target)`：创建/编辑副本参数，含基于副本建副本
  - `useTaskProgress(taskId)`：SSE 订阅进度（任务中心用的 SSE，非 WebSocket）
  - `useContextMenu(target)`：右键菜单（收藏 / 格式转换 / 描述 / 打标 / 建副本）
  - `useVideoAbLoop(player)`：v10 无插件实现，`timeupdate` 检测 B 点回跳
  - `useImageCropper(target)`：react-easy-crop 参数读写
  - `useAiChat(scope)`：带入全文 / 选中文字
- **移动端**：断点隐藏侧栏与菜单（`菜单可隐藏`），阅读器全屏优先，分屏在窄屏退化为上下排列。
- **默认静音**：`<video muted playsInline autoplay={false}>`，用户主动开启。

---

## 七、后台任务中心

### 7.1 任务状态机

```
queued → running → succeeded
             ├→ paused → queued（resume）
             ├→ failed → queued（retry，attempt+1）
             └→ cancelled
```

### 7.2 关键字段与语义

- `progress` 0–100 + `stage` 文本（如"切分 12/340 片"）+ `payload` 存上下文，保证暂停后可续。
- `attempt / max_attempts`：失败重试上限（默认 3，可配置）。
- `cancel_requested / pause_requested`：协作式标志，worker 在每个切分点检查。
- `lease_owner / lease_expires_at`：租约；worker 崩溃后由回收器超时重置为 `queued`，实现"可恢复"。
- 领取：SQLite 用 `BEGIN IMMEDIATE`；PG 用 `FOR UPDATE SKIP LOCKED`。
- 进度推送：SSE `/api/tasks/stream`，前端展示阶段、百分比、当前项、错误详情。

### 7.3 纳入任务的操作

建立/同步小说库、建立索引、格式转换、繁简批量转换、AI 批量打标/描述/大纲、大批量副本生成。

---

## 八、索引 / RAG / AI 设计

### 8.1 索引配置默认值

| 参数 | 默认值 | 说明 |
|---|---|---|
| chunk_size | 1000 tokens | 可调 |
| chunk_overlap | 150 tokens | 可调 |
| embedding_model | 用户手动填写（OpenAI 兼容 base_url + model） | 不预设厂商 |
| batch_size | 64 | 可调 |
| concurrency | 4 | `asyncio.Semaphore` |
| max_retries | 3 | SDK 自带重试 + 任务表重试，避免叠加 |
| 索引范围 | 全库 / 指定文件 / 指定副本（含选段） | 用户可选 |

### 8.2 流程

选范围 → 建任务 → 切分（按段落优先、token 上限兜底）→ 批量 embedding → upsert LanceDB（`library_id` 分区，存 `file_id/copy_id/chunk_index/text/vector`）→ 进度回写。检索时按 `library_id` + tag 元数据过滤 + 向量召回，返回片段与可跳转定位。

### 8.3 AI 能力

- 小说内提问：带入全文或选中文字（受上下文窗口限制时分块召回）。
- 批量打 tag / 写描述 / 剧情大纲：预设提示词存 `prompt_template`，用户可改；温度等参数进 `ai_config.params`。
- 繁简转换：OpenCC，`t2s` 默认；可配置为新建副本（P1）而非覆盖原文件。

### 8.4 格式转换预设

| 类型 | 预设 | 说明 |
|---|---|---|
| 视频 | H.264/MP4 CRF 20 preset slow，AAC 96k（或静音） | 画质近似无损、体积可控 |
| 视频 | H.265/MP4 CRF 24 preset medium，AAC 96k | 更小体积 |
| 图片 | **JPEG q=85 + 渐进式 + 保留 ICC/EXIF（移除 GPS）** | 照片类通用最佳平衡点；PNG 无损用于图形/透明 |
| 小说 | txt / md | 保留原文件，产物策略见 Q1 |

- ffmpeg：Docker 内 apt 安装（Debian 源含 libx264/libx265）；本地用 `imageio-ffmpeg` 兜底。
- 自动下载：提供"检测/下载 ffmpeg"接口，走 BtbN GPL 静态包（含 libx265），支持配置代理（Q3 环境已有 `127.0.0.1:10808`）。
- `.docx`：前端用 `docx-preview` 渲染展示，后端用 `python-docx` 提取纯文本用于索引；`.doc`（旧 OLE 二进制）**不支持**，入库时提示用户先转换为 `.docx`（Q4，移除 LibreOffice 以控制镜像体积）。

---

## 九、MCP + Skill 设计

### 9.1 MCP Server

- 框架：`mcp` SDK v2 的 FastMCP，`streamable_http_app()` mount 到 `/api/mcp`。
- 连接 URL：`http(s)://<前端地址>/api/mcp`（前端反代 `/api` 到后端；需放行 `Mcp-*` 头与 `Mcp-Session-Id`）。
- 安全：允许主机白名单（否则 421）；工具集严格受限：

| 工具 | 权限 |
|---|---|
| `search_novels(plot/tag/keyword)`、`find_by_tag`、`get_file`、`list_copies` | 只读 |
| `search_vector(query, scope)` | 只读 |
| `task_status(task_id)` | 只读 |
| `create_excerpt_copy`、`create_edit_copy`、`create_convert_copy` | **仅新建副本** |
| `describe_file`、`tag_copy` | 仅写副本元数据 |

- 明确**不提供**：delete、move、overwrite、rename 原文件、修改原文件内容、执行任意命令。所有写工具记录审计日志。

### 9.2 Skill（zip 包）

- 随前端 `/help` 页面提供下载，包含：`SKILL.md`（工具清单 + 调用示例 + "禁止删除/只建副本"约束）、`mcp-config.json`（指向 `<前端地址>/api/mcp`）、`README.md`。
- 前端帮助页内嵌连接方法、参数说明与下载入口，地址一律用当前前端域名动态生成。

---

## 十、Docker / CI-CD

### 10.1 Dockerfile 要点（依据 uv 官方文档）

```dockerfile
FROM ghcr.io/astral-sh/uv:python3.13-trixie-slim AS builder
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=0
WORKDIR /app
RUN --mount=type=cache,target=/root/.cache/uv \
    --mount=type=bind,source=backend/uv.lock,target=uv.lock \
    uv sync --frozen --no-install-project --no-editable
COPY backend /app
RUN --mount=type=cache,target=/root/.cache/uv uv sync --locked --no-editable

FROM oven/bun:1.4-alpine AS frontend
WORKDIR /web
COPY frontend/package.json frontend/bun.lockb ./
RUN bun install --frozen-lockfile
COPY frontend .
RUN bun run build

FROM python:3.13-slim-trixie
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
COPY --from=builder /app/.venv /app/.venv
COPY --from=frontend /web/dist /app/app/static
ENV PATH="/app/.venv/bin:$PATH"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
```

- `.dockerignore` 排除 `.venv`、`node_modules`、`dist`、`.env`。
- 镜像只含前端编译产物（无 node_modules / 源码）。

### 10.2 CI/CD

- `ci.yml`：PR/push 触发，后端 `uv sync --frozen` + pytest + ruff；前端 `bun install --frozen-lockfile` + `bun run build` + typecheck；容器构建冒烟。
- `release.yml`：tag 推送触发，构建单镜像并同时推送 Docker Hub 与 GHCR（多架构 amd64/arm64），生成 Release Notes。
- 国内源：PyPI 用清华/阿里镜像、npm/bun 用 npmmirror、Docker 用可用加速器；GitHub 不可达时用 `127.0.0.1:10808` 代理。

---

## 十一、里程碑规划

> 每个里程碑结束都必须：编译通过 + 启动冒烟（curl 关键端点）+ 前端连通验证；不通过不进入下一阶段。

| 阶段 | 名称 | 交付物 | 依赖 | 验收 |
|---|---|---|---|---|
| **M0** | 骨架与基础设施 | git init、前后端脚手架、Alembic、配置校验、结构化日志、类型化错误、健康检查、Dockerfile、CI 骨架 | — | `curl /health` 通过；前端可构建 |
| **M1** | 数据模型与库同步 | 全部表迁移、fsspec 三种协议、watchdog + 轮询、增量扫描、任务表雏形 | M0 | 建库后文件入库；新增文件自动出现 |
| **M2** | 阅读核心 | 文件列表（虚拟滚动）、小说阅读、图片查看、视频播放（默认静音）、右键菜单、URL 状态 | M1 | 大文件不卡死；URL 可恢复页面 |
| **M3** | **副本系统** | 选段 / 图片编辑 / 视频 AB+倍速+裁剪 / 副本链 / 下标标识 / 副本渲染 | M2 | 原件 hash 不变；副本可再建副本 |
| **M4** | 组织与分屏 | tag、收藏、集合、历史、分屏拖拽与保存、移动端适配 | M3 | 分屏刷新后布局与文件保持 |
| **M5** | 任务中心 | 进度/阶段/暂停/继续/重试/取消、SSE 推送、租约恢复 | M1 | 中断 worker 后任务可续 |
| **M6** | 索引与 AI | LanceDB 索引、配置与切分、并发重试、向量检索、AI 问答、批量打标/描述/大纲、繁简转换 | M3,M5 | 召回结果可定位；提示词可改 |
| **M7** | 格式转换 | ffmpeg 检测/下载、预设、任务化转换、产物与副本关联 | M5 | 转换不损画质；参数可配代理 |
| **M8** | MCP + Skill + 帮助 | MCP Server、工具白名单、审计日志、Skill zip、前端帮助页 | M2,M3,M6 | 助手可检索并建副本；无法删除 |
| **M9** | 加固与发布 | OpenAPI 完善、安全头、限流、优雅停机、Docker Hub/GHCR 自动发布、端到端测试 | 全部 | tag 推送自动出镜像 |

**建议推进节奏**：M0→M1→M2→M3 为可用闭环（先能读书 + 副本）；M4/M5 并行穿插；M6/M7 为智能化；M8/M9 收尾对外。每阶段结束时我会给出交付清单与冒烟结果，再进入下一阶段。

---

## 十二、已确认决策（Q&A，2026-12-01）

| 编号 | 决策 | 落地点 |
|---|---|---|
| **Q1** | 格式转换产物**直接写入原文件所在目录**，文件名在原文件名后追加标识（如 `movie.mp4` → `movie.h265.mp4`、`photo.png` → `photo.webp`）。产物遵守"新增而非覆盖"，通过 `copy.artifact_path` 关联到对应副本，同步时被识别为新文件。 | §4.2、M7 |
| **Q2** | **暂不开发鉴权**，单用户。预留扩展位但不做登录/多租户。 | §10、MCP 安全仅白名单 |
| **Q3** | 未答复，采用默认：阅读库根目录可为容器内挂载路径或宿主机路径（fsspec URI 统一）；SMB/WebDAV 凭据经 UI 配置加密存 DB，不写 `.env`。 | §4.1 `library` 表 |
| **Q4** | **不接受 LibreOffice**。**前端用 `docx-preview` 打开 docx**，后端 `python-docx` 仅提取纯文本用于索引；`.doc`（旧 OLE）**不支持**，入库时提示用户先转 docx。 | §2.1、§2.2、§8.4 |
| **Q5** | 视频"画面裁剪"**仅按参数在播放时显示**，不导出裁剪后视频文件。 | §4.2、M3 |
| **Q6** | 繁简转换**为每个小说单独提供开关并持久记住**（per-file 持久化），开启时新建副本（P1）。 | §8.3、M6 |

---

## 十三、工程约定

1. **国内源优先**：PyPI 清华/阿里、npmmirror、Docker 加速器；GitHub 不可达走 `127.0.0.1:10808` 代理。
2. **密钥**：只写 `.env`（已 gitignore）与 DB 加密字段，`.env.example` 仅占位。
3. **依赖引入前**：检查 `package.json` / `pyproject.toml`，给出安装命令与用途。
4. **每阶段编译检查**：后端 ruff + pytest；前端 tsc + build；`curl` 冒烟。
5. **文档**：本规划为总纲；API 参数指南与 MCP/Skill 帮助在实现阶段同步产出到 `docs/`。
