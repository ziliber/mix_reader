import * as React from 'react'
import { Virtuoso } from 'react-virtuoso'

import { useNovelText } from '@/features/library/queries'

interface Props {
  fileId: string
  isDocx: boolean
  simplify: boolean | undefined
  initialIndex: number
  onIndexChange: (i: number) => void
}

/** 小说正文：react-virtuoso 变高段落虚拟滚动，滚动位置节流写入 URL（P5）。 */
export function NovelReader({
  fileId,
  isDocx,
  simplify,
  initialIndex,
  onIndexChange,
}: Props) {
  const [fontSize, setFontSize] = React.useState(17)
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const startRef = React.useRef(initialIndex)

  React.useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  const { data, isLoading, isError } = useNovelText(fileId, { simplify })
  const paragraphs = data?.paragraphs ?? []

  if (isDocx) return <DocxViewer fileId={fileId} />

  if (isLoading) return <CenterHint>正在加载正文…</CenterHint>
  if (isError) return <CenterHint>正文加载失败，请确认文件仍存在且已同步。</CenterHint>
  if (paragraphs.length === 0) return <CenterHint>正文为空。</CenterHint>

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center justify-end gap-1 border-b px-3 py-1.5 text-xs text-muted-foreground">
        字号
        <button
          className="rounded px-2 py-0.5 hover:bg-accent"
          onClick={() => setFontSize((s) => Math.max(12, s - 1))}
        >
          A−
        </button>
        <button
          className="rounded px-2 py-0.5 hover:bg-accent"
          onClick={() => setFontSize((s) => Math.min(30, s + 1))}
        >
          A+
        </button>
        <span className="ml-2">{data?.total_paragraphs ?? 0} 段 · {data?.encoding}</span>
        {data?.simplify && <span className="ml-1 text-primary">繁→简</span>}
      </div>
      <div className="min-h-0 flex-1">
        <Virtuoso
          data={paragraphs}
          initialTopMostItemIndex={startRef.current}
          increaseViewportBy={{ top: 400, bottom: 600 }}
          itemContent={(_index, para) =>
            para.trim() === '' ? (
              <div className="h-3" />
            ) : (
              <p
                className="mx-auto max-w-3xl px-5 indent-[2em] leading-[1.9]"
                style={{ fontSize, marginTop: 10, marginBottom: 10 }}
              >
                {para}
              </p>
            )
          }
          rangeChanged={({ startIndex }) => {
            if (timer.current) clearTimeout(timer.current)
            timer.current = setTimeout(() => onIndexChange(startIndex), 500)
          }}
        />
      </div>
    </div>
  )
}

function CenterHint({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
      {children}
    </div>
  )
}

/** Q4：docx 由前端 docx-preview 直接渲染，后端不参与展示。 */
function DocxViewer({ fileId }: { fileId: string }) {
  const ref = React.useRef<HTMLDivElement>(null)
  const [state, setState] = React.useState<'loading' | 'ok' | 'error'>('loading')

  React.useEffect(() => {
    let cancelled = false
    const run = async () => {
      try {
        const resp = await fetch(`/api/files/${fileId}/content`)
        if (!resp.ok) throw new Error(String(resp.status))
        const buf = await resp.arrayBuffer()
        const { renderAsync } = await import('docx-preview')
        if (cancelled || !ref.current) return
        ref.current.innerHTML = ''
        await renderAsync(buf, ref.current, undefined, {
          className: 'docx',
          inWrapper: true,
          ignoreWidth: false,
          ignoreHeight: false,
        })
        if (!cancelled) setState('ok')
      } catch {
        if (!cancelled) setState('error')
      }
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [fileId])

  return (
    <div className="h-full overflow-y-auto bg-white p-4 dark:bg-neutral-100">
      {state === 'loading' && <CenterHint>正在渲染 docx…</CenterHint>}
      {state === 'error' && <CenterHint>docx 渲染失败。</CenterHint>}
      <div ref={ref} className="mx-auto max-w-4xl text-black" />
    </div>
  )
}
