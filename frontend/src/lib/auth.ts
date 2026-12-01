// Basic Auth 凭证管理：单用户，凭证存 localStorage（base64），无用户管理/注册界面。
import { useSyncExternalStore } from 'react'

const STORAGE_KEY = 'mix_reader_auth'

let cachedToken: string | null = null
let needsLogin = false
let version = 0
const listeners = new Set<() => void>()

function readStorage(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

function emit() {
  version += 1
  for (const l of listeners) l()
}

export function getBasicToken(): string | null {
  if (cachedToken === null) cachedToken = readStorage()
  return cachedToken
}

export function isAuthed(): boolean {
  return !!getBasicToken()
}

export function setBasicUserPassword(username: string, password: string): void {
  const raw = btoa(unescape(encodeURIComponent(`${username}:${password}`)))
  try {
    localStorage.setItem(STORAGE_KEY, raw)
  } catch {
    /* ignore quota/private-mode */
  }
  cachedToken = raw
  emit()
}

export function clearBasicAuth(): void {
  cachedToken = null
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* ignore */
  }
  emit()
}

export function subscribeAuth(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** 供 apiFetch 在 401 时调用，弹出登录框。 */
export function requireLogin(): void {
  needsLogin = true
  emit()
}

export function dismissLogin(): void {
  needsLogin = false
  emit()
}

export function loginOpen(): boolean {
  return needsLogin
}

/** 供 API 请求动态读凭证；未登录返回 null。 */
export function authHeader(): string | null {
  const t = getBasicToken()
  return t ? `Basic ${t}` : null
}

/** 将同源 /api 路径转成内嵌 Basic 凭证的绝对 URL（用于 <img>/<video>/<audio> 等
 *  无法手动带 header 的媒体加载）。未登录时原样相对返回。 */
export function embedCredential(path: string): string {
  const token = getBasicToken()
  if (!token) return path
  try {
    const decoded = decodeURIComponent(escape(atob(token)))
    const sep = decoded.indexOf(':')
    if (sep <= 0) return path
    const user = encodeURIComponent(decoded.slice(0, sep))
    const pass = encodeURIComponent(decoded.slice(sep + 1))
    const origin = window.location.origin
    return `${origin.replace(/^https?:\/\//, `$&${user}:${pass}@`)}${path}`
  } catch {
    return path
  }
}

function getSnapshot() {
  return version
}

/**
 * React hook：订阅鉴权状态（token 变化 / 是否弹登录框）。
 * 返回 { authed, loginOpen }。
 */
export function useAuthState(): { authed: boolean; loginOpen: boolean } {
  useSyncExternalStore(subscribeAuth, getSnapshot, getSnapshot)
  return { authed: isAuthed(), loginOpen: needsLogin }
}