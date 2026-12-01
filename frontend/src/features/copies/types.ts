import type { CopyKind } from '@/lib/api'

/** 各阅读器在编辑态产出的「待创建副本」草稿。 */
export interface CopyDraft {
  kind: CopyKind
  params: Record<string, unknown>
  defaultTitle: string
}

/** 阅读器统一回调：请求创建副本（由 ReaderPage 决定 source 是原件还是当前副本）。 */
export type OnCreateCopy = (draft: CopyDraft) => void

/** 从副本链合并参数里安全取值的辅助。 */
export function param<T>(params: Record<string, unknown>, key: string, fallback: T): T {
  const v = params[key]
  return (v === undefined || v === null ? fallback : v) as T
}
