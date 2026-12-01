import * as React from 'react'
import { Pause, Play, RotateCcw, X } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  useCancelTask,
  usePauseTask,
  useResumeTask,
  useRetryTask,
  useTasks,
  TASK_STATUS_LABELS,
  TASK_TYPE_LABELS,
} from '@/features/tasks/queries'
import type { TaskItem, TaskStatus } from '@/lib/api'
import { cn } from '@/lib/utils'

const STATUS_STYLE: Record<TaskStatus, string> = {
  queued: 'bg-secondary text-secondary-foreground',
  running: 'bg-blue-500/15 text-blue-600',
  pausing: 'bg-blue-500/15 text-blue-600',
  cancelling: 'bg-amber-500/15 text-amber-600',
  paused: 'bg-amber-500/15 text-amber-600',
  succeeded: 'bg-emerald-500/15 text-emerald-600',
  failed: 'bg-red-500/15 text-red-600',
  cancelled: 'bg-muted text-muted-foreground',
}

function TaskRow({ t }: { t: TaskItem }) {
  const pause = usePauseTask()
  const resume = useResumeTask()
  const cancel = useCancelTask()
  const retry = useRetryTask()

  const running = t.status === 'running' || t.status === 'pausing' || t.status === 'cancelling'
  const title = TASK_TYPE_LABELS[t.type] ?? t.type
  const libName =
    typeof t.payload.library_id === 'string'
      ? String(t.payload.library_id).slice(0, 8)
      : null

  return (
    <div className="rounded-lg border p-3">
      <div className="flex items-center gap-2">
        <span className="font-medium">{title}</span>
        {libName && <span className="text-xs text-muted-foreground">#{libName}</span>}
        <Badge className={cn('ml-auto', STATUS_STYLE[t.status])}>
          {TASK_STATUS_LABELS[t.status]}
        </Badge>
      </div>

      <div className="mt-2 flex items-center gap-2">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
          <div
            className={cn('h-full rounded-full transition-all', running ? 'bg-blue-500' : 'bg-primary')}
            style={{ width: `${t.progress}%` }}
          />
        </div>
        <span className="w-10 text-right text-xs tabular-nums text-muted-foreground">
          {Math.round(t.progress)}%
        </span>
      </div>

      <div className="mt-1.5 flex min-h-4 items-center justify-between text-xs text-muted-foreground">
        <span className="truncate">{t.stage || '—'}</span>
        <span className="shrink-0">
          {t.attempt}/{t.max_attempts} 次
        </span>
      </div>

      {t.error && (
        <p className="mt-1 truncate text-xs text-red-600" title={t.error}>
          错误：{t.error}
        </p>
      )}

      {/* 操作按钮 */}
      <div className="mt-2 flex gap-1">
        {(t.status === 'running' || t.status === 'pausing') && (
          <Button size="sm" variant="outline" onClick={() => pause.mutate(t.id)} disabled={pause.isPending}>
            <Pause className="size-3" /> 暂停
          </Button>
        )}
        {t.status === 'paused' && (
          <Button size="sm" variant="outline" onClick={() => resume.mutate(t.id)} disabled={resume.isPending}>
            <Play className="size-3" /> 继续
          </Button>
        )}
        {(t.status === 'running' || t.status === 'queued' || t.status === 'paused') && (
          <Button size="sm" variant="outline" onClick={() => cancel.mutate(t.id)} disabled={cancel.isPending}>
            <X className="size-3" /> 取消
          </Button>
        )}
        {(t.status === 'failed' || t.status === 'cancelled') && (
          <Button size="sm" variant="outline" onClick={() => retry.mutate(t.id)} disabled={retry.isPending}>
            <RotateCcw className="size-3" /> 重试
          </Button>
        )}
      </div>
    </div>
  )
}

export function TasksPage() {
  const [filter, setFilter] = React.useState<'all' | TaskStatus>('all')
  const { data, isLoading } = useTasks(filter === 'all' ? {} : { status: filter })

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6">
      <div className="mx-auto max-w-3xl">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <h1 className="mr-auto text-xl font-bold">任务中心</h1>
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value as 'all' | TaskStatus)}
            className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            aria-label="任务筛选"
          >
            <option value="all">全部</option>
            <option value="running">执行中</option>
            <option value="queued">排队中</option>
            <option value="succeeded">成功</option>
            <option value="failed">失败</option>
            <option value="paused">已暂停</option>
            <option value="cancelled">已取消</option>
          </select>
        </div>

        {isLoading ? (
          <p className="text-sm text-muted-foreground">加载中…</p>
        ) : (data?.items ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">暂无任务。耗时操作（如同步阅读库、建立索引、格式转换）会在此显示进度。</p>
        ) : (
          <div className="space-y-2">
            {(data?.items ?? []).map((t) => (
              <TaskRow key={t.id} t={t} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}