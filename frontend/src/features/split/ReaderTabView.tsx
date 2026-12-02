/**
 * 分屏内的单个阅读面板渲染。
 *
 * - image / animation：直接展示大图
 * - video：视频播放（保留控制条）
 * - text：用 useTextContent 按段落渲染可滚动正文（分屏场景的轻量阅读，不含单屏那套复杂分页/标记交互）
 * - 其它：占位提示
 */
import * as React from 'react'
import { FileQuestion, Loader2 } from 'lucide-react'

import { useFile, useTextContent } from '@/features/library/queries'
import { contentUrl, type FileItem } from '@/lib/api'

function TextPane({ fileId, simplify }: { fileId: string; simplify?: boolean }) {
  const { data, isLoading } = useTextContent(fileId, {
    simplify,
    limit: 100000,
  })
  const scrollRef = React.useRef<HTMLDivElement>(null)
  if (isLoading || !data) {
    return (
      <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> 加载正文…
      </div>
    )
  }
  return (
    <div
      ref={scrollRef}
      className="h-full overflow-y-auto px-5 py-4 text-[15px] leading-7 text-foreground"
    >
      {data.paragraphs?.length ? (
        data.paragraphs.map((p, i) => (
          <p key={i} className="mb-3 break-words">{p || '\u00A0'}</p>
        ))
      ) : (
        <p className="text-center text-muted-foreground">（空正文）</p>
      )}
      {data.total_paragraphs > (data.paragraphs?.length ?? 0) && (
        <p className="pt-2 text-center text-xs text-muted-foreground">
          仅预览前 {data.paragraphs?.length} / {data.total_paragraphs} 段
        </p>
      )}
    </div>
  )
}

function renderByType(f: FileItem) {
  if (f.media_type === 'image' || f.media_type === 'animation') {
    return (
      <img
        key={f.id}
        src={contentUrl(f.id)}
        alt=""
        className="h-full w-full object-contain"
      />
    )
  }
  if (f.media_type === 'video') {
    return (
      <video
        key={f.id}
        src={contentUrl(f.id)}
        controls
        muted
        autoPlay
        className="h-full w-full object-contain"
      />
    )
  }
  if (f.media_type === 'text') {
    return <TextPane fileId={f.id} simplify={f.simplify} />
  }
  return (
    <div className="flex h-full items-center justify-center gap-2 text-xs text-muted-foreground">
      <FileQuestion className="size-4" /> 暂不支持该类型分屏预览
    </div>
  )
}

export function ReaderTabView({ fileId }: { fileId: string }) {
  const { data: file } = useFile(fileId)
  if (!file) {
    return (
      <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
        加载中…
      </div>
    )
  }
  return renderByType(file)
}