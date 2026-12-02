// 类型化 fetch 封装：Base URL 走环境变量，统一错误结构，4xx 不重试、5xx 退避。
import { authHeader, clearBasicAuth, embedCredential, requireLogin } from '@/lib/auth'

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api'

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public detail?: unknown,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

interface ApiErrorBody {
  code?: string
  message?: string
  detail?: unknown
}

async function handle<T>(resp: Response): Promise<T> {
  if (!resp.ok) {
    let body: ApiErrorBody = { message: resp.statusText }
    try {
      body = (await resp.json()) as ApiErrorBody
    } catch {
      // 非 JSON 错误体时保留状态文本
    }
    throw new ApiError(
      resp.status,
      body.code ?? 'http_error',
      body.message ?? resp.statusText,
      body.detail,
    )
  }
  if (resp.status === 204) return undefined as T
  return (await resp.json()) as T
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = authHeader()
  const resp = await fetch(`${BASE_URL}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: token } : {}),
      ...init?.headers,
    },
    ...init,
  })

  // 401：触发登录框（单用户鉴权）。Health 不做登录触发。
  if (resp.status === 401) {
    requireLogin()
    if (!path.startsWith('/health')) {
      clearBasicAuth()
    }
  }

  return handle<T>(resp)
}

/** 二进制/媒体内容直链（img src、video src），走 /api 前缀以便前端反代。
 *  启用鉴权时内嵌 Basic 凭证，使 <img>/<video> 等无法带请求头的资源也能加载。 */
export function contentUrl(fileId: string, download = false): string {
  return embedCredential(
    `${BASE_URL}/files/${fileId}/content${download ? '?download=1' : ''}`,
  )
}

export type Health = {
  status: string
  app: string
  version: string
}

export async function health(): Promise<Health> {
  const resp = await fetch('/health')
  return handle<Health>(resp)
}

// ---------- Libraries ----------
export interface Library {
  id: string
  name: string
  root_uri: string
  protocol: string
  sync_policy: string
  auto_sync_interval_s: number
  status: string
  last_synced_at: string | null
  created_at: string
  updated_at: string
}

export interface LibraryIn {
  name: string
  root_uri: string
  protocol?: string
  credentials_ref?: string | null
  sync_policy?: string
  auto_sync_interval_s?: number
}

/** 目录树里的一个文件：disk 实时列出；已按需入库的才有 file_id（可打开/收藏/副本）。 */
export interface TreeFile {
  name: string
  path: string
  size: number
  media_type: string
  file_id: string | null
  missing: boolean
}

export interface TreeResult {
  path: string
  parent: string
  dirs: string[]
  files: TreeFile[]
}

export const librariesApi = {
  list: () => apiFetch<Library[]>('/libraries'),
  get: (id: string) => apiFetch<Library>(`/libraries/${id}`),
  create: (data: LibraryIn) =>
    apiFetch<Library>('/libraries', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: Partial<LibraryIn>) =>
    apiFetch<Library>(`/libraries/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  remove: (id: string) => apiFetch<void>(`/libraries/${id}`, { method: 'DELETE' }),
  sync: (id: string) =>
    apiFetch<{ task_id: string; status: string }>(`/libraries/${id}/sync`, { method: 'POST' }),
  browse: (id: string, path = '') =>
    apiFetch<{ name: string; path: string; type: string; size: number | null }[]>(
      `/libraries/${id}/browse?path=${encodeURIComponent(path)}`,
    ),
  // 目录树：实时读取文件系统，不依赖全量入库。
  tree: (id: string, path = '') =>
    apiFetch<TreeResult>(`/libraries/${id}/tree?path=${encodeURIComponent(path)}`),
  // 点开文件时按需入库，返回稳定 file_id。
  ensureFile: (id: string, path: string) =>
    apiFetch<{ file_id: string; media_type: string; created: boolean }>(
      `/libraries/${id}/ensure-file`,
      { method: 'POST', body: JSON.stringify({ path }) },
    ),
}

// ---------- Files ----------
export interface FileItem {
  id: string
  library_id: string
  path: string
  name: string
  media_type: 'novel' | 'image' | 'animation' | 'video' | 'other'
  mime_type: string | null
  size: number
  mtime: string | null
  content_hash: string | null
  description: string | null
  favorite: boolean
  missing: boolean
  simplify: boolean
  copy_count: number
  created_at: string
  updated_at: string
}

export interface FileList {
  items: FileItem[]
  total: number
  limit: number
  offset: number
}

export interface FileQuery {
  library_id?: string
  media_type?: string
  keyword?: string
  tag?: string
  favorite?: boolean
  include_missing?: boolean
  sort?: 'name' | 'size' | 'mtime' | 'created_at' | 'updated_at'
  order?: 'asc' | 'desc'
  limit?: number
  offset?: number
}

export interface FileUpdate {
  name?: string
  path?: string
  description?: string
  favorite?: boolean
  simplify?: boolean
}

export interface NovelText {
  file_id: string
  encoding: string
  offset: number
  limit: number
  total_paragraphs: number
  paragraphs: string[]
  simplify: boolean
}

function queryString(q: object): string {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(q)) {
    if (v !== undefined && v !== null && v !== '') p.set(k, String(v))
  }
  const s = p.toString()
  return s ? `?${s}` : ''
}

export const filesApi = {
  list: (q: FileQuery) => apiFetch<FileList>(`/files${queryString(q)}`),
  get: (id: string) => apiFetch<FileItem>(`/files/${id}`),
  text: (id: string, params: { simplify?: boolean; offset?: number; limit?: number } = {}) =>
    apiFetch<NovelText>(`/files/${id}/text${queryString(params)}`),
  update: (id: string, data: FileUpdate) =>
    apiFetch<FileItem>(`/files/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  remove: (id: string, physical = false) =>
    apiFetch<{ deleted: boolean; physical: boolean; orphaned_copies: number }>(
      `/files/${id}?physical=${physical}`,
      { method: 'DELETE' },
    ),
}

// ---------- Copies ----------
export type CopyKind =
  | 'novel_excerpt' | 'novel_format' | 'image_edit' | 'video_edit' | 'format_convert'

export interface RootFileInfo {
  id: string
  library_id: string
  name: string
  path: string
  media_type: string
}

export interface ChainNode {
  id: string
  kind: string
  title: string
  params: Record<string, unknown>
}

export interface CopyItem {
  id: string
  source_type: 'file' | 'copy'
  source_id: string
  root_file_id: string | null
  kind: CopyKind
  title: string
  description: string | null
  params: Record<string, unknown>
  artifact_path: string | null
  favorite: boolean
  orphaned: boolean
  child_count: number
  created_at: string
  updated_at: string
}

export interface CopyDetail extends CopyItem {
  resolved_params: Record<string, unknown>
  chain: ChainNode[]
  root_file: RootFileInfo | null
}

export interface CopyList {
  items: CopyItem[]
  total: number
  limit: number
  offset: number
}

export interface CopyIn {
  source_type: 'file' | 'copy'
  source_id: string
  kind: CopyKind
  title: string
  description?: string
  params: Record<string, unknown>
  favorite?: boolean
}

export interface CopyUpdate {
  title?: string
  description?: string
  params?: Record<string, unknown>
  favorite?: boolean
}

export interface CopyQuery {
  source_type?: 'file' | 'copy'
  source_id?: string
  root_file_id?: string
  kind?: string
  favorite?: boolean
  include_orphaned?: boolean
  limit?: number
  offset?: number
}

export const copiesApi = {
  list: (q: CopyQuery) => apiFetch<CopyList>(`/copies${queryString(q)}`),
  get: (id: string) => apiFetch<CopyDetail>(`/copies/${id}`),
  render: (id: string) => apiFetch<CopyDetail>(`/copies/${id}/render`),
  create: (data: CopyIn) =>
    apiFetch<CopyDetail>('/copies', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: CopyUpdate) =>
    apiFetch<CopyDetail>(`/copies/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  remove: (id: string) => apiFetch<void>(`/copies/${id}`, { method: 'DELETE' }),
}

// ---------- Tags ----------
export type TargetType = 'file' | 'copy'

export interface Tag {
  id: string
  name: string
  color: string | null
  usage_count: number
}

export interface TagList {
  items: Tag[]
  total: number
}

export interface TagTarget {
  target_type: TargetType
  target_id: string
}

export interface TagTargetOut extends TagTarget {
  title: string | null
  media_type: string | null
}

export const tagsApi = {
  list: () => apiFetch<TagList>('/tags'),
  create: (data: { name: string; color?: string }) =>
    apiFetch<Tag>('/tags', { method: 'POST', body: JSON.stringify(data) }),
  remove: (id: string) => apiFetch<void>(`/tags/${id}`, { method: 'DELETE' }),
  attach: (id: string, target: TagTarget) =>
    apiFetch<{ attached: boolean }>(`/tags/${id}/attach`, {
      method: 'POST',
      body: JSON.stringify(target),
    }),
  detach: (id: string, target: TagTarget) =>
    apiFetch<void>(`/tags/${id}/attach`, { method: 'DELETE', body: JSON.stringify(target) }),
  targets: (id: string) => apiFetch<TagTargetOut[]>(`/tags/${id}/targets`),
}

// ---------- Collections ----------
export interface Collection {
  id: string
  name: string
  description: string | null
  item_count: number
  created_at: string
  updated_at: string
}

export interface CollectionItem {
  id: string
  collection_id: string
  target_type: TargetType
  target_id: string
  position: number
  title: string | null
}

export const collectionsApi = {
  list: () => apiFetch<Collection[]>('/collections'),
  create: (data: { name: string; description?: string }) =>
    apiFetch<Collection>('/collections', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: { name?: string; description?: string }) =>
    apiFetch<Collection>(`/collections/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  remove: (id: string) => apiFetch<void>(`/collections/${id}`, { method: 'DELETE' }),
  items: (id: string) => apiFetch<CollectionItem[]>(`/collections/${id}/items`),
  addItem: (id: string, item: TagTarget & { position?: number }) =>
    apiFetch<CollectionItem>(`/collections/${id}/items`, {
      method: 'POST',
      body: JSON.stringify(item),
    }),
  removeItem: (id: string, item: TagTarget) =>
    apiFetch<void>(`/collections/${id}/items`, {
      method: 'DELETE',
      body: JSON.stringify(item),
    }),
}

// ---------- Favorites / History / Config ----------
export interface Favorite {
  target_type: TargetType
  target_id: string
  title: string
  media_type: string | null
  note: string | null
  created_at: string | null
}

export interface HistoryItem {
  id: string
  target_type: TargetType
  target_id: string
  position: Record<string, unknown>
  visited_at: string
  title: string | null
}

export const orgApi = {
  favorites: () => apiFetch<Favorite[]>('/favorites'),
  createFavorite: (data: TagTarget & { note?: string | null }) =>
    apiFetch<Favorite>('/favorites', { method: 'POST', body: JSON.stringify(data) }),
  updateFavorite: (target_type: TargetType, target_id: string, data: { note?: string | null }) =>
    apiFetch<Favorite>(`/favorites/${target_type}/${target_id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  removeFavorite: (target_type: TargetType, target_id: string) =>
    apiFetch<void>(`/favorites?target_type=${target_type}&target_id=${target_id}`, {
      method: 'DELETE',
    }),
  history: () => apiFetch<HistoryItem[]>('/history'),
  addHistory: (item: TagTarget & { position?: Record<string, unknown> }) =>
    apiFetch<HistoryItem>('/history', { method: 'POST', body: JSON.stringify(item) }),
  clearHistory: () => apiFetch<void>('/history', { method: 'DELETE' }),
  config: () => apiFetch<Config>('/config'),
  updateConfig: (data: Partial<Config>) =>
    apiFetch<Config>('/config', { method: 'PUT', body: JSON.stringify(data) }),
}

export interface Config {
  history_limit: number
  default_sort: string
}

export const configApi = {
  get: () => apiFetch<Config>('/config'),
  update: (data: Partial<Config>) =>
    apiFetch<Config>('/config', { method: 'PUT', body: JSON.stringify(data) }),
}

// ---------- Tasks ----------
export type TaskStatus =
  | 'queued' | 'running' | 'pausing' | 'cancelling' | 'paused'
  | 'succeeded' | 'failed' | 'cancelled'

export interface TaskItem {
  id: string
  type: string
  payload: Record<string, unknown>
  status: TaskStatus
  stage: string
  progress: number
  error: string | null
  attempt: number
  max_attempts: number
  cancel_requested: boolean
  pause_requested: boolean
  started_at: string | null
  finished_at: string | null
  created_at: string
}

export interface TaskList {
  items: TaskItem[]
  total: number
  limit: number
  offset: number
}

export interface TaskActionReturn {
  id: string
  status: TaskStatus
  action: string
}

export const tasksApi = {
  list: (q: { status?: string; type?: string; limit?: number; offset?: number } = {}) =>
    apiFetch<TaskList>(`/tasks${queryString(q)}`),
  create: (data: { type: string; payload?: Record<string, unknown>; max_attempts?: number }) =>
    apiFetch<TaskItem>('/tasks', { method: 'POST', body: JSON.stringify(data) }),
  get: (id: string) => apiFetch<TaskItem>(`/tasks/${id}`),
  pause: (id: string) => apiFetch<TaskActionReturn>(`/tasks/${id}/pause`, { method: 'POST' }),
  cancel: (id: string) => apiFetch<TaskActionReturn>(`/tasks/${id}/cancel`, { method: 'POST' }),
  resume: (id: string) => apiFetch<TaskActionReturn>(`/tasks/${id}/resume`, { method: 'POST' }),
  retry: (id: string) => apiFetch<TaskActionReturn>(`/tasks/${id}/retry`, { method: 'POST' }),
  streamUrl: () => `${BASE_URL}/tasks/stream`,
}

// ---------- AI ----------
export interface AIConfigItem {
  id: string
  name: string
  base_url: string
  model: string
  params: Record<string, unknown>
  purpose: 'chat' | 'embedding'
  has_api_key: boolean
  created_at: string
  updated_at: string
}

export interface AIConfigIn {
  name?: string
  base_url: string
  api_key?: string
  model: string
  params?: Record<string, unknown>
  purpose: 'chat' | 'embedding'
}

export interface PromptTemplateItem {
  id: string
  key: string
  content: string
  description: string | null
  created_at: string
  updated_at: string
}

export interface IndexConfigItem {
  id: string
  library_id: string
  embedding_config_id: string | null
  chunk_size: number
  chunk_overlap: number
  batch_size: number
  concurrency: number
  max_retries: number
  scope: Record<string, unknown>
  status: string
  created_at: string
  updated_at: string
}

export interface SearchHit {
  file_id: string | null
  copy_id: string | null
  title: string
  text: string
  chunk_index: number
  score: number
}

export interface SearchResult {
  query: string
  hits: SearchHit[]
}

export const aiApi = {
  // 模型配置
  configs: () => apiFetch<AIConfigItem[]>('/ai/configs'),
  createConfig: (data: AIConfigIn) =>
    apiFetch<AIConfigItem>('/ai/configs', { method: 'POST', body: JSON.stringify(data) }),
  updateConfig: (id: string, data: Partial<AIConfigIn & { api_key?: string }>) =>
    apiFetch<AIConfigItem>(`/ai/configs/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  removeConfig: (id: string) => apiFetch<void>(`/ai/configs/${id}`, { method: 'DELETE' }),
  // 一键获取模型列表（OpenAI 兼容 /models）
  models: (data: { base_url: string; api_key?: string }) =>
    apiFetch<{ models: string[] }>('/ai/models', { method: 'POST', body: JSON.stringify(data) }),
  // 提示词
  prompts: () => apiFetch<PromptTemplateItem[]>('/ai/prompts'),
  updatePrompt: (key: string, data: { content?: string; description?: string }) =>
    apiFetch<PromptTemplateItem>(`/ai/prompts/${key}`, { method: 'PATCH', body: JSON.stringify(data) }),
  createPrompt: (data: { key: string; content: string; description?: string }) =>
    apiFetch<PromptTemplateItem>('/ai/prompts', { method: 'POST', body: JSON.stringify(data) }),
  removePrompt: (key: string) => apiFetch<void>(`/ai/prompts/${key}`, { method: 'DELETE' }),
  // 索引配置
  indexConfig: (libraryId: string) =>
    apiFetch<IndexConfigItem | null>(`/index/config?library_id=${libraryId}`),
  createIndexConfig: (data: {
    library_id: string
    embedding_config_id: string
    chunk_size?: number
    chunk_overlap?: number
    batch_size?: number
    concurrency?: number
    max_retries?: number
    scope?: Record<string, unknown>
  }) => apiFetch<IndexConfigItem>('/index/config', { method: 'POST', body: JSON.stringify(data) }),
  updateIndexConfig: (id: string, data: Partial<IndexConfigItem>) =>
    apiFetch<IndexConfigItem>(`/index/config/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  buildIndex: (libraryId: string) =>
    apiFetch<{ task_id: string; status: string }>(
      `/index/build?library_id=${libraryId}`,
      { method: 'POST' },
    ),
  // 检索
  search: (libraryId: string, q: string, topK = 8) =>
    apiFetch<SearchResult>(
      `/index/search?library_id=${libraryId}&q=${encodeURIComponent(q)}&top_k=${topK}`,
    ),
  // 小说提问
  ask: (fileId: string, data: { question: string; selection?: string; chat_config_id?: string }) =>
    apiFetch<{ answer: string }>(`/novels/${fileId}/ask`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  // 批量增强
  enhance: (libraryId: string, data: { kind: string; file_ids?: string[]; config_id?: string }) =>
    apiFetch<{ task_id: string; status: string; kind: string }>(
      `/ai/enhance?library_id=${libraryId}`,
      { method: 'POST', body: JSON.stringify(data) },
    ),
}

// ---------- 格式转换（M7） ----------

export interface FfmpegStatus {
  available: boolean
  path: string | null
  version: string | null
  encoders: string[]
  download_hint?: string | null
}

export interface ConvertPreset {
  id: string
  label: string
  media: 'video' | 'image' | 'novel'
  description: string
  ext: string
}

export const convertApi = {
  detectFfmpeg: () => apiFetch<FfmpegStatus>(`/convert/detect-ffmpeg`),
  presets: (media?: string) =>
    apiFetch<{ items: ConvertPreset[] }>(`/convert/presets${media ? `?media=${media}` : ''}`),
  formats: () => apiFetch<Record<string, string[]>>(`/convert/formats`),
  // 创建转换任务；返回任务 id，进度走任务中心轮询
  create: (fileId: string, preset?: string, toExt?: string) =>
    apiFetch<TaskItem>(
      `/convert?file_id=${fileId}${preset ? `&preset=${encodeURIComponent(preset)}` : ''}${
        toExt ? `&to_ext=${encodeURIComponent(toExt)}` : ''
      }`,
      { method: 'POST' },
    ),
  // 副本产物访问 URL（media 场景内嵌 Basic 凭证）
  artifactUrl: (copyId: string) =>
    embedCredential(`${BASE_URL}/convert/copies/${copyId}/artifact`),
}

// ---------- 目录浏览（新建阅读库前选择目录） ----------

export interface BrowseEntry {
  name: string
  path: string
  type: 'directory' | 'file' | ''
  size: number | null
}

export interface BrowseResult {
  items: BrowseEntry[]
  current: string
  parent: string | null
  root: string | null
}

export interface BrowseParams {
  protocol?: string
  root_uri?: string
  path?: string
  host?: string
  base_url?: string
  username?: string
  password?: string
}

export const browseApi = {
  list: (params: BrowseParams) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v != null && v !== ''),
    ).toString()
    return apiFetch<BrowseResult>(`/browse?${qs}`)
  },
}

export { BASE_URL }
