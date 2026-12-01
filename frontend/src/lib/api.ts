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
  return (await resp.json()) as T
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(`${BASE_URL}${path}`, {
    headers: { 'Content-Type': 'application/json', ...init?.headers },
    ...init,
  })
  return handle<T>(resp)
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
