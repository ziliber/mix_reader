import * as React from 'react'
import { Columns, Plus, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { useLibraries, useFiles, useFile } from '@/features/library/queries'
import { cn } from '@/lib/utils'

const SPLIT_STORAGE_KEY = 'mix-reader.split-layout'

interface PaneState {
  fileId: string
  copyId?: string
}

interface SplitLayout {
  orientation: 'horizontal' | 'vertical'
  ratio: number // 0..1，第一个面板占比
  left: PaneState | null
  right: PaneState | null
}

const defaultLayout: SplitLayout = {
  orientation: 'horizontal',
  ratio: 0.5,
  left: null,
  right: null,
}

function loadLayout(): SplitLayout {
  try {
    const raw = localStorage.getItem(SPLIT_STORAGE_KEY)
    if (!raw) return defaultLayout
    return { ...defaultLayout, ...(JSON.parse(raw) as SplitLayout) }
  } catch {
    return defaultLayout
  }
}

/** 简易可拖拽分割条：垂直 / 水平方向都可以。 */
function useResizer(
  ref: React.RefObject<HTMLDivElement | null>,
  orientation: 'horizontal' | 'vertical',
  onRatio: (r: number) => void,
) {
  const draggingRef = React.useRef(false)

  const onPointerDown = (e: React.PointerEvent) => {
    e.preventDefault()
    draggingRef.current = true
    const rect = ref.current?.getBoundingClientRect()
    if (!rect) return
    const onMove = (ev: PointerEvent) => {
      if (!draggingRef.current) return
      const isH = orientation === 'horizontal'
      const total = isH ? rect.width : rect.height
      const pos = isH ? ev.clientX - rect.left : ev.clientY - rect.top
      const r = Math.min(0.9, Math.max(0.1, pos / total))
      onRatio(r)
    }
    const onUp = () => {
      draggingRef.current = false
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }
  return { onPointerDown }
}

function Pane({
  state,
  onChange,
  onClose,
}: {
  state: PaneState | null
  onChange: (s: PaneState | null) => void
  onClose: () => void
}) {
  const [adding, setAdding] = React.useState(false)
  const [selectLib, setSelectLib] = React.useState('')
  const { data: libraries } = useLibraries()
  const { data: files } = useFiles(selectLib ? { library_id: selectLib, limit: 1000 } : {})

  const firstLib = libraries?.[0]
  React.useEffect(() => {
    if (!selectLib && firstLib) setSelectLib(firstLib.id)
  }, [selectLib, firstLib])

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col border bg-card">
      <div className="flex shrink-0 items-center gap-1 border-b px-2 py-1">
        <Columns className="size-3.5 text-muted-foreground" />
        <Button variant="ghost" size="sm" onClick={() => setAdding(true)}>
          <Plus className="size-3.5" /> {state ? '更换' : '添加文件'}
        </Button>
        {state && (
          <span className="min-w-0 flex-1 truncate px-1 text-xs text-muted-foreground">
            {state.fileId.slice(0, 8)}
          </span>
        )}
        {state && (
          <Button variant="ghost" size="icon" className="size-7" onClick={onClose} aria-label="关闭面板">
            <X className="size-3.5" />
          </Button>
        )}
      </div>

      {state ? (
        <PaneContent fileId={state.fileId} />
      ) : (
        <div className="flex flex-1 items-center justify-center text-xs text-muted-foreground">
          未选择文件
        </div>
      )}

      <Dialog open={adding} onClose={() => setAdding(false)} title="选择要展示的文件">
        <div className="space-y-2">
          <select
            value={selectLib}
            onChange={(e) => setSelectLib(e.target.value)}
            className="h-8 w-full rounded-md border border-input bg-background px-2 text-sm"
            aria-label="阅读库"
          >
            {(libraries ?? []).map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </select>
          <div className="max-h-64 overflow-y-auto">
            {(files?.items ?? []).length === 0 ? (
              <p className="p-3 text-center text-xs text-muted-foreground">
                请先同步阅读库以加载文件。
              </p>
            ) : (
              (files?.items ?? []).map((f) => (
                <button
                  key={f.id}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent"
                  onClick={() => {
                    onChange({ fileId: f.id })
                    setAdding(false)
                  }}
                >
                  <span className="truncate">{f.name}</span>
                </button>
              ))
            )}
          </div>
        </div>
      </Dialog>
    </div>
  )
}

function PaneContent({ fileId }: { fileId: string }) {
  const { data: file } = useFile(fileId)
  if (!file) return <div className="flex flex-1 items-center justify-center text-xs text-muted-foreground">加载中…</div>
  const f = file
  if (f.media_type === 'image' || f.media_type === 'animation') {
    return <img src={`/api/files/${f.id}/content`} alt="" className="h-full w-full object-contain" />
  }
  if (f.media_type === 'video') {
    return (
      <video src={`/api/files/${f.id}/content`} controls muted autoPlay className="h-full w-full object-contain" />
    )
  }
  if (f.media_type === 'novel') {
    return <div className="flex flex-1 items-center justify-center text-xs text-muted-foreground">小说请在单屏阅读器打开（完整分屏小说阅读将随里程碑完善）。</div>
  }
  return <div className="flex flex-1 items-center justify-center text-xs text-muted-foreground">暂不支持该类型分屏预览。</div>
}

export function SplitPage() {
  const containerRef = React.useRef<HTMLDivElement>(null)
  const [layout, setLayout] = React.useState<SplitLayout>(loadLayout)
  const [saved, setSaved] = React.useState(false)

  const persist = (next: SplitLayout) => {
    setLayout(next)
    try {
      localStorage.setItem(SPLIT_STORAGE_KEY, JSON.stringify(next))
      setSaved(true)
      window.setTimeout(() => setSaved(false), 1500)
    } catch {
      /* ignore */
    }
  }

  const { onPointerDown } = useResizer(containerRef, layout.orientation, (r) =>
    persist({ ...layout, ratio: r }),
  )

  const first = layout.left
  const second = layout.right
  const isH = layout.orientation === 'horizontal'
  const splitStyle = isH
    ? { flexBasis: `${layout.ratio * 100}%` }
    : { flexBasis: `${layout.ratio * 100}%` }

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b px-3 py-2">
        <Columns className="size-4" />
        <span className="font-semibold">分屏</span>
        <span className="text-xs text-muted-foreground">同屏对比任意文件，可拖动分割条调整，布局自动保存</span>
        <div className="ml-auto flex items-center gap-2">
          <select
            value={layout.orientation}
            onChange={(e) => persist({ ...layout, orientation: e.target.value as 'horizontal' | 'vertical' })}
            className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            aria-label="分屏方向"
          >
            <option value="horizontal">左右分屏</option>
            <option value="vertical">上下分屏</option>
          </select>
          <Button
            variant="outline"
            size="sm"
            onClick={() => persist({ ...defaultLayout, orientation: layout.orientation })}
          >
            重置
          </Button>
          {saved && <span className="text-xs text-emerald-600">已保存 ✓</span>}
        </div>
      </div>

      <div
        ref={containerRef}
        className={cn('flex min-h-0 flex-1', isH ? 'flex-row' : 'flex-col')}
      >
        <div style={splitStyle} className="min-h-0 min-w-0">
          <Pane
            state={first}
            onChange={(s) => persist({ ...layout, left: s })}
            onClose={() => persist({ ...layout, left: null })}
          />
        </div>

        <div
          onPointerDown={onPointerDown}
          className={cn('shrink-0 touch-none bg-border hover:bg-primary', isH ? 'w-1.5 cursor-col-resize' : 'h-1.5 cursor-row-resize')}
          style={{ flexBasis: isH ? '0.375rem' : '0.375rem' }}
          title="拖动调整分屏比例"
        />

        <div style={{ flex: 1 }} className="min-h-0 min-w-0">
          <Pane
            state={second}
            onChange={(s) => persist({ ...layout, right: s })}
            onClose={() => persist({ ...layout, right: null })}
          />
        </div>
      </div>
    </div>
  )
}