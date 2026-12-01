import * as React from 'react'
import { useNavigate } from '@tanstack/react-router'
import { AlertTriangle, CheckCircle2, FileOutput, Loader2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { useCreateConvert, useDetectFfmpeg, usePresets } from '@/features/convert/queries'
import type { FileItem } from '@/lib/api'
import { cn } from '@/lib/utils'

const MEDIA_LABEL: Record<string, string> = {
  video: '视频',
  image: '图片',
  novel: '小说',
}

/** 格式转换对话框：选择预设/目标格式，创建后台转换任务。 */
export function ConvertDialog({
  open,
  onClose,
  file,
}: {
  open: boolean
  onClose: () => void
  file: FileItem
}) {
  const navigate = useNavigate()
  const { data: ffmpeg } = useDetectFfmpeg()
  const { data: presetsResp } = usePresets(file.media_type)
  const create = useCreateConvert()
  const [selected, setSelected] = React.useState<string | null>(null)
  const [done, setDone] = React.useState<string | null>(null)

  const presets = presetsResp?.items ?? []
  const needsFfmpeg = file.media_type === 'video' || file.media_type === 'image'

  React.useEffect(() => {
    if (open) {
      setSelected(null)
      setDone(null)
      // 默认选中第一个可用预设
      if (presets.length && needsFfmpeg) {
        const pref = file.media_type === 'image' ? (file.name.toLowerCase().endsWith('.png') ? 'png' : 'jpg') : 'h265'
        if (presets.some((p) => p.id === pref)) setSelected(pref)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, presets.length, file.media_type])

  const submit = () => {
    if (!selected) return
    void create.mutate(
      { fileId: file.id, preset: selected },
      {
        onSuccess: (task) => {
          setDone(task.id)
        },
        onError: () => setDone('error'),
      },
    )
  }

  const goTasks = () => {
    onClose()
    void navigate({ to: '/tasks' })
  }

  return (
    <Dialog open={open} onClose={onClose} title={`格式转换 — ${file.name}`}>
      <div className="space-y-4">
        {/* ffmpeg 状态提示 */}
        {needsFfmpeg &&
          (ffmpeg ? (
            ffmpeg.available ? (
              <div className="flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700">
                <CheckCircle2 className="size-4 shrink-0" />
                ffmpeg 可用<span className="text-muted-foreground">（{ffmpeg.version}）</span>
                {ffmpeg.encoders?.length ? (
                  <span className="text-muted-foreground">· {ffmpeg.encoders.join(' / ')}</span>
                ) : null}
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700">
                <AlertTriangle className="size-4 shrink-0" />
                ffmpeg 不可用，无法转换媒体文件
                {ffmpeg.download_hint ? <span className="text-muted-foreground">（{ffmpeg.download_hint}）</span> : null}
              </div>
            )
          ) : (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> 检测 ffmpeg…
            </div>
          ))}

        {/* 预设选择 */}
        <div className="space-y-2">
          <div className="text-xs font-medium text-muted-foreground">
            {MEDIA_LABEL[file.media_type] ?? '文件'}转换预设
          </div>
          {presets.length === 0 && (
            <div className="text-xs text-muted-foreground">该类型暂无可用预设。</div>
          )}
          <div className="grid grid-cols-1 gap-2">
            {presets.map((p) => (
              <button
                key={p.id}
                disabled={needsFfmpeg && !ffmpeg?.available}
                className={cn(
                  'flex items-start gap-3 rounded-md border px-3 py-2 text-left transition-colors',
                  selected === p.id
                    ? 'border-primary bg-primary/5'
                    : 'hover:bg-accent disabled:opacity-50',
                )}
                onClick={() => setSelected(p.id)}
              >
                <FileOutput className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0">
                  <span className="block text-sm font-medium">
                    {p.label}
                    <span className="ml-1 rounded bg-muted px-1 text-xs font-normal text-muted-foreground">
                      .{p.ext}
                    </span>
                  </span>
                  <span className="block text-xs text-muted-foreground">{p.description}</span>
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* 成功提示 */}
        {done && done !== 'error' && (
          <div className="flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700">
            <CheckCircle2 className="size-4 shrink-0" />
            转换任务已提交
          </div>
        )}
        {done === 'error' && (
          <div className="flex items-center gap-2 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-700">
            <AlertTriangle className="size-4 shrink-0" />
            提交失败，请稍后重试
          </div>
        )}

        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            关闭
          </Button>
          {done && done !== 'error' ? (
            <Button onClick={goTasks}>查看任务进度</Button>
          ) : (
            <Button
              onClick={submit}
              disabled={!selected || (needsFfmpeg && !ffmpeg?.available) || create.isPending}
            >
              {create.isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" /> 提交中…
                </>
              ) : (
                '开始转换'
              )}
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  )
}