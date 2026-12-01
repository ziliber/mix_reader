import * as React from 'react'
import { Virtuoso } from 'react-virtuoso'
import { Scissors } from 'lucide-react'

import { Button } from '@/components/ui/button'
import type { OnCreateCopy } from '@/features/copies/types'
import { param } from '@/features/copies/types'
import { useNovelText } from '@/features/library/queries'

interface Props {
  fileId: string
  isDocx: boolean
  simplify: boolean | undefined
  initialIndex: number
  onIndexChange: (i: number) => void
  // M3：编辑/副本能力
  onCreateCopy?: OnCreateCopy
  copyParams?: Record<string, unknown>
  // M6：向上透传选中文字供「向模型提问」使用
  onSelectionChange?: (text: string) => void
}

/** 小说正文：react-virtuoso 变高段落虚拟滚动，滚动位置节流写入 URL（P5）。
 *  支持选中文字建立选段副本；当传入 copyParams 时渲染副本选段（只读）。 */
export function NovelReader({
  fileId,
  isDocx,
  simplify,
  initialIndex,
  onIndexChange,
  onCreateCopy,
  copyParams,
  onSelectionChange,
}: Props) {
  const [fontSize, setFontSize] = React.useState(17)
  const [selection, setSelection] = React.useState<
    { text: string; rect: DOMRect; startOffset: number } | null
  >(null)
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const startRef = React.useRef(initialIndex)
  const contentRef = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  // 选段副本：优先直接渲染副本自带文本，抗原文变动。
  const excerptText = copyParams ? param<string>(copyParams, 'text', '') : ''
  const isExcerpt = !!copyParams && excerptText.length > 0
  const { data, isLoading, isError } = useNovelText(fileId, { simplify })
  const paragraphs = isExcerpt
    ? excerptText.split('\n')
    : (data?.paragraphs ?? [])

  const captureSelection = () => {
    const sel = window.getSelection()
    const text = sel?.toString().trim() ?? ''
    if (!sel || !text || sel.rangeCount === 0 || !contentRef.current) {
      setSelection(null)
      return
    }
    // 由选区所在段落的 data-pidx 计算真实「全文字符偏移」，供检索定位上下文。
    const node = sel.anchorNode
    const el = (node instanceof Element ? node : node?.parentElement)?.closest('[data-pidx]')
    let startOffset = 0
    if (el) {
      const pidx = Number(el.getAttribute('data-pidx') ?? 0)
      const before = paragraphs.slice(0, pidx).reduce((n, p) => n + p.length + 1, 0)
      startOffset = before + (sel.anchorOffset || 0)
    }
    const rect = sel.getRangeAt(0).getBoundingClientRect()
    setSelection({ text, rect, startOffset })
    onSelectionChange?.(text)
  }

  const createExcerpt = () => {
    if (!selection || !onCreateCopy) return
    void (async () => {
      // 原文全文哈希：副本抗原文变动（渲染优先用 text，检索用 offset + hash 校验）。
      const fullText = paragraphs.join('\n')
      let sourceSha = ''
      try {
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(fullText))
        sourceSha = Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('')
      } catch {
        sourceSha = ''
      }
      onCreateCopy({
        kind: 'novel_excerpt',
        defaultTitle: `选段 · ${selection.text.slice(0, 12)}…`,
        params: {
          text: selection.text,
          start_offset: selection.startOffset,
          end_offset: selection.startOffset + selection.text.length,
          source_sha256: sourceSha,
          excerpt_of_copy: !!copyParams,
        },
      })
    })()
    window.getSelection()?.removeAllRanges()
    setSelection(null)
    onSelectionChange?.('')  // 清除上传的选中文字
  }

  if (isDocx) return <DocxViewer fileId={fileId} />

  if (!isExcerpt && isLoading) return <CenterHint>正在加载正文…</CenterHint>
  if (!isExcerpt && isError) return <CenterHint>正文加载失败，请确认文件仍存在且已同步。</CenterHint>
  if (paragraphs.length === 0) return <CenterHint>正文为空。</CenterHint>

  return (
    <div className="relative flex h-full flex-col">
      <div className="flex shrink-0 items-center justify-end gap-1 border-b px-3 py-1.5 text-xs text-muted-foreground">
        {isExcerpt && <span className="mr-auto text-primary">选段副本（只读渲染）</span>}
        字号
        <button className="rounded px-2 py-0.5 hover:bg-accent" onClick={() => setFontSize((s) => Math.max(12, s - 1))}>A−</button>
        <button className="rounded px-2 py-0.5 hover:bg-accent" onClick={() => setFontSize((s) => Math.min(30, s + 1))}>A+</button>
        <span className="ml-2">{data?.total_paragraphs ?? paragraphs.length} 段 · {data?.encoding ?? 'copy'}</span>
        {data?.simplify && <span className="ml-1 text-primary">繁→简</span>}
      </div>
      <div
        ref={contentRef}
        className="min-h-0 flex-1"
        onMouseUp={captureSelection}
        onTouchEnd={captureSelection}
      >
        <Virtuoso
          data={paragraphs}
          initialTopMostItemIndex={startRef.current}
          increaseViewportBy={{ top: 400, bottom: 600 }}
          itemContent={(_index, para) =>
            para.trim() === '' ? (
              <div className="h-3" />
            ) : (
              <p
                data-pidx={_index}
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

      {selection && onCreateCopy && (
        <Button
          size="sm"
          className="fixed z-40 shadow-lg"
          style={{ left: selection.rect.left, top: Math.max(8, selection.rect.top - 44) }}
          onClick={createExcerpt}
        >
          <Scissors className="size-4" /> 建立选段副本（{selection.text.length} 字）
        </Button>
      )}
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
    return () => { cancelled = true }
  }, [fileId])

  return (
    <div className="h-full overflow-y-auto bg-white p-4 dark:bg-neutral-100">
      {state === 'loading' && <CenterHint>正在渲染 docx…</CenterHint>}
      {state === 'error' && <CenterHint>docx 渲染失败。</CenterHint>}
      <div ref={ref} className="mx-auto max-w-4xl text-black" />
    </div>
  )
}
