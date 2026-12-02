import * as React from 'react'
import { Virtuoso } from 'react-virtuoso'
import { Copy, PenLine, Scissors } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { useContextMenu, type ContextMenuItem } from '@/components/ui/context-menu'
import type { OnCreateCopy } from '@/features/copies/types'
import { param } from '@/features/copies/types'
import { useTextContent } from '@/features/library/queries'

interface Props {
  fileId: string
  isDocx: boolean
  simplify: boolean | undefined
  initialIndex: number
  onIndexChange: (i: number) => void
  onCreateCopy?: OnCreateCopy
  copyParams?: Record<string, unknown>
  onSelectionChange?: (text: string) => void
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** 文本正文：react-virtuoso 虚拟滚动（查看）+ 编辑模式（contenteditable 全文编辑）+ 选段副本。 */
export function TextReader({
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
  const [editing, setEditing] = React.useState(false)
  const editRef = React.useRef<HTMLDivElement>(null)
  const [selection, setSelection] = React.useState<
    { text: string; rect: DOMRect; startOffset: number } | null
  >(null)
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const startRef = React.useRef(initialIndex)
  const contentRef = React.useRef<HTMLDivElement>(null)
  const { open } = useContextMenu()

  React.useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  const excerptText = copyParams ? param<string>(copyParams, 'text', '') : ''
  const isExcerpt = !!copyParams && excerptText.length > 0
  const { data, isLoading, isError } = useTextContent(fileId, { simplify })
  const paragraphs = isExcerpt ? excerptText.split('\n') : (data?.paragraphs ?? [])

  const captureSelection = () => {
    const sel = window.getSelection()
    const text = sel?.toString().trim() ?? ''
    if (!sel || !text || sel.rangeCount === 0 || !contentRef.current) {
      setSelection(null)
      return
    }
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

  const createExcerpt = (text: string, startOffset: number) => {
    if (!onCreateCopy) return
    void (async () => {
      const fullText = paragraphs.join('\n')
      let sourceSha = ''
      try {
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(fullText))
        sourceSha = Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('')
      } catch {
        sourceSha = ''
      }
      onCreateCopy({
        kind: 'text_excerpt',
        defaultTitle: `选段 · ${text.slice(0, 12)}…`,
        params: {
          text,
          start_offset: startOffset,
          end_offset: startOffset + text.length,
          source_sha256: sourceSha,
          excerpt_of_copy: !!copyParams,
        },
      })
    })()
    window.getSelection()?.removeAllRanges()
    setSelection(null)
    onSelectionChange?.('')
  }

  const createExcerptFromSel = () => {
    if (!selection) return
    createExcerpt(selection.text, selection.startOffset)
  }

  // 正文右键：选中文字时提供「保存为副本」；否则交给上层（阅读器大菜单）。
  const onBodyContextMenu = (e: React.MouseEvent) => {
    const sel = window.getSelection()
    const text = sel?.toString().trim() ?? ''
    if (sel && text && sel.rangeCount > 0) {
      e.preventDefault()
      e.stopPropagation()
      const node = sel.anchorNode
      const el = (node instanceof Element ? node : node?.parentElement)?.closest('[data-pidx]')
      let startOffset = 0
      if (el) {
        const pidx = Number(el.getAttribute('data-pidx') ?? 0)
        const before = paragraphs.slice(0, pidx).reduce((n, p) => n + p.length + 1, 0)
        startOffset = before + (sel.anchorOffset || 0)
      }
      const items: ContextMenuItem[] = [
        {
          label: '保存为副本',
          icon: <Scissors className="size-4" />,
          onSelect: () => createExcerpt(text, startOffset),
        },
      ]
      open(e, items)
    }
  }

  const startEdit = () => {
    setEditing(true)
  }
  const cancelEdit = () => {
    setEditing(false)
    if (editRef.current) editRef.current.innerText = paragraphs.join('\n')
  }
  const saveEdits = () => {
    if (!onCreateCopy || !editRef.current) return
    const edited = editRef.current.innerText.trim()
    if (!edited) return
    onCreateCopy({
      kind: 'text_excerpt',
      defaultTitle: '编辑副本',
      params: {
        text: edited,
        start_offset: 0,
        end_offset: edited.length,
        source_sha256: '',
        excerpt_of_copy: !!copyParams,
      },
    })
    setEditing(false)
  }

  if (isDocx) return <DocxViewer fileId={fileId} />

  if (!editing && !isExcerpt && isLoading) return <CenterHint>正在加载正文…</CenterHint>
  if (!editing && !isExcerpt && isError) return <CenterHint>正文加载失败，请确认文件仍存在且已同步。</CenterHint>
  if (!editing && paragraphs.length === 0) return <CenterHint>正文为空。</CenterHint>

  return (
    <div className="relative flex h-full flex-col">
      <div className="flex shrink-0 items-center justify-end gap-1 border-b px-3 py-1.5 text-xs text-muted-foreground">
        {isExcerpt && <span className="mr-auto text-primary">选段副本（只读渲染）</span>}
        {!isExcerpt && !editing && (
          <>
            字号
            <button className="rounded px-2 py-0.5 hover:bg-accent" onClick={() => setFontSize((s) => Math.max(12, s - 1))}>A−</button>
            <button className="rounded px-2 py-0.5 hover:bg-accent" onClick={() => setFontSize((s) => Math.min(30, s + 1))}>A+</button>
            <span className="ml-2">{data?.total_paragraphs ?? paragraphs.length} 段 · {data?.encoding ?? 'copy'}</span>
            {data?.simplify && <span className="ml-1 text-primary">繁→简</span>}
            <button className="ml-2 flex items-center gap-1 rounded border px-2 py-0.5 hover:bg-accent" onClick={startEdit}>
              <PenLine className="size-3" /> 编辑
            </button>
          </>
        )}
        {!isExcerpt && editing && (
          <>
            <span className="mr-auto text-primary">编辑模式 · 可修改正文</span>
            <button className="ml-2 flex items-center gap-1 rounded px-2 py-0.5 hover:bg-accent" onClick={cancelEdit}>取消</button>
            <button className="ml-1 flex items-center gap-1 rounded bg-primary px-2 py-0.5 text-primary-foreground hover:opacity-90" onClick={saveEdits}>
              <Copy className="size-3" /> 保存副本
            </button>
          </>
        )}
      </div>

      {editing ? (
        <div
          ref={editRef}
          contentEditable
          suppressContentEditableWarning
          spellCheck={false}
          className="min-h-0 flex-1 overflow-y-auto px-5 py-3 outline-none"
          style={{ fontSize }}
          dangerouslySetInnerHTML={{ __html: escapeHtml(paragraphs.join('\n')).replace(/\n/g, '<br/>') }}
        />
      ) : (
        <div
          ref={contentRef}
          className="min-h-0 flex-1"
          onMouseUp={captureSelection}
          onTouchEnd={captureSelection}
          onContextMenu={onBodyContextMenu}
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
      )}

      {!editing && selection && onCreateCopy && (
        <Button
          size="sm"
          className="fixed z-40 shadow-lg"
          style={{ left: selection.rect.left, top: Math.max(8, selection.rect.top - 44) }}
          onClick={createExcerptFromSel}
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