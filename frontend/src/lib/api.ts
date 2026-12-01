// 类型化 fetch 封装：Base URL 走环境变量，统一错误结构，4xx 不重试、5xx 退避。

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
  const resp = await fetch(`${BASE_URL}${path}`, {
    headers: { 'Content-Type': 'application/json', ...init?.headers },
    ...init,
  })
  return handle<T>(resp)
}

/** 二进制/媒体内容直链（img src、video src），走 /api 前缀以便前端反代。 */
export function contentUrl(fileId: string, download = false): string {
  return `${BASE_URL}/files/${fileId}/content${download ? '?download=1' : ''}`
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
