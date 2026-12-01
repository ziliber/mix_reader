import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { tasksApi, type TaskStatus } from '@/lib/api'

/** 任务列表查询（不自动刷新；SSE 或手动刷新手动在下发）。 */
export function useTasks(filter: { status?: string } = {}) {
  return useQuery({
    queryKey: ['tasks', filter],
    queryFn: () => tasksApi.list({ status: filter.status ?? undefined, limit: 100 }),
    refetchInterval: 3000, // 轮询兜底；SSE 启用时前端可切换为实时推送
  })
}

export function useTask(id: string) {
  return useQuery({
    queryKey: ['tasks', 'detail', id],
    queryFn: () => tasksApi.get(id),
    enabled: !!id,
    refetchInterval: 3000,
  })
}

export function usePauseTask() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => tasksApi.pause(id),
    onSettled: () => qc.invalidateQueries({ queryKey: ['tasks'] }),
  })
}

export function useResumeTask() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => tasksApi.resume(id),
    onSettled: () => qc.invalidateQueries({ queryKey: ['tasks'] }),
  })
}

export function useCancelTask() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => tasksApi.cancel(id),
    onSettled: () => qc.invalidateQueries({ queryKey: ['tasks'] }),
  })
}

export function useRetryTask() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => tasksApi.retry(id),
    onSettled: () => qc.invalidateQueries({ queryKey: ['tasks'] }),
  })
}

export function useCreateTask() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: { type: string; payload?: Record<string, unknown>; max_attempts?: number }) =>
      tasksApi.create(data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tasks'] }),
  })
}

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  queued: '排队中',
  running: '执行中',
  pausing: '暂停中',
  cancelling: '取消中',
  paused: '已暂停',
  succeeded: '成功',
  failed: '失败',
  cancelled: '已取消',
}

export const TASK_TYPE_LABELS: Record<string, string> = {
  scan_library: '同步阅读库',
  index_novels: '建立小说索引',
  convert_format: '格式转换',
}