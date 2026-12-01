import * as React from 'react'
import { useNavigate, useParams, useSearch } from '@tanstack/react-router'
import {
  ArrowLeft, Bookmark, BookmarkCheck, Copy, ExternalLink, Languages,
  MoreHorizontal, Star,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import { useContextMenu, type ContextMenuItem } from '@/components/ui/context-menu'
import { useFile, useUpdateFile } from '@/features/library/queries'
import { ImageViewer } from '@/features/reader/ImageViewer'
import { NovelReader } from '@/features/reader/NovelReader'
import { VideoPlayer } from '@/features/reader/VideoPlayer'
import type { FileItem } from '@/lib/api'
import { defaultLibrarySearch } from '@/lib/search'
import { MEDIA_LABELS } from '@/lib/utils'

export function ReaderPage() {
  const { fileId } = useParams({ from: '/reader/$fileId' })
  const search = useSearch({ from: '/reader/$fileId' })
  const navigate = useNavigate({ from: '/reader/$fileId' })
  const { data: file, isLoading } = useFile(fileId)
  const update = useUpdateFile()
  const { open } = useContextMenu()
  const [descOpen, setDescOpen] = React.useState(false)
  const [descText, setDescText] = React.useState('')

  const setSearch = (patch: Partial<typeof search>) =>
    void navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })

  // Q6：auto 时沿用文件持久开关，1/0 显式覆盖。
  const simplify =
    search.simplify === 'auto' ? (file?.simplify ?? false) : search.simplify === '1'

  const onContextMenu = (e: React.MouseEvent) => {
    if (!file) return
    const items: ContextMenuItem[] = [
      {
        label: file.favorite ? '取消收藏' : '收藏',
        icon: file.favorite ? <BookmarkCheck className="size-4" /> : <Bookmark className="size-4" />,
        onSelect: () => update.mutate({ id: file.id, data: { favorite: !file.favorite } }),
      },
      {
        label: '写描述 / 剧情大纲',
        icon: <MoreHorizontal className="size-4" />,
        onSelect: () => {
          setDescText(file.description ?? '')
          setDescOpen(true)
        },
      },
      ...(file.media_type === 'novel'
        ? [
            {
              label: '繁简转换（每篇小说记住）',
              icon: <Languages className="size-4" />,
              onSelect: () =>
                update.mutate({ id: file.id, data: { simplify: !file.simplify } }),
            } as ContextMenuItem,
          ]
        : []),
      {
        label: '打标签',
        icon: <Star className="size-4" />,
        disabled: true, // M4
      },
      {
        label: '建立副本…',
        icon: <Copy className="size-4" />,
        disabled: true, // M3
      },
      { label: '', separator: true },
      {
        label: '返回文件列表',
        icon: <ExternalLink className="size-4" />,
        onSelect: () =>
          void navigate({
            to: '/library/$libraryId',
            params: { libraryId: file.library_id },
            search: defaultLibrarySearch,
          }),
      },
    ]
    open(e, items)
  }

  if (isLoading) return <Hint>加载中…</Hint>
  if (!file) return <Hint>文件不存在或已被移出索引。</Hint>

  return (
    <div className="flex h-full flex-col" onContextMenu={onContextMenu}>
      {/* 工具栏 */}
      <div className="flex shrink-0 items-center gap-2 border-b px-2 py-2 md:px-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={() =>
            void navigate({
              to: '/library/$libraryId',
              params: { libraryId: file.library_id },
              search: defaultLibrarySearch,
            })
          }
          aria-label="返回"
        >
          <ArrowLeft className="size-4" />
        </Button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">
            {file.name}
            {file.copy_count > 0 && <sup className="ml-0.5 text-xs text-primary">{file.copy_count}</sup>}
          </p>
          <p className="truncate text-xs text-muted-foreground">{file.path}</p>
        </div>
        <Badge variant="secondary" className="hidden sm:inline-flex">
          {MEDIA_LABELS[file.media_type]}
        </Badge>
        {file.media_type === 'novel' && !file.name.toLowerCase().endsWith('.docx') && (
          <div className="flex items-center gap-1.5 text-xs">
            <Languages className="size-4 text-muted-foreground" />
            <span className="hidden text-muted-foreground sm:inline">繁→简</span>
            <Switch
              checked={simplify}
              onCheckedChange={(v) => setSearch({ simplify: v ? '1' : '0' })}
              aria-label="繁简转换"
            />
          </div>
        )}
        <Button
          variant="ghost"
          size="icon"
          onClick={() => update.mutate({ id: file.id, data: { favorite: !file.favorite } })}
          aria-label="收藏"
        >
          {file.favorite ? (
            <BookmarkCheck className="size-4 fill-amber-400 text-amber-400" />
          ) : (
            <Bookmark className="size-4" />
          )}
        </Button>
      </div>

      {/* 内容区 */}
      <div className="min-h-0 flex-1">
        <ReaderBody
          file={file}
          simplify={simplify}
          initialIndex={search.p}
          onIndexChange={(p) => setSearch({ p })}
          rate={search.rate}
          muted={search.muted === '1'}
          onRateChange={(rate) => setSearch({ rate })}
          onMutedChange={(m) => setSearch({ muted: m ? '1' : '0' })}
        />
      </div>

      <Dialog open={descOpen} onClose={() => setDescOpen(false)} title="描述 / 剧情大纲">
        <textarea
          value={descText}
          onChange={(e) => setDescText(e.target.value)}
          rows={6}
          className="w-full rounded-md border border-input bg-background p-2 text-sm"
        />
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDescOpen(false)}>取消</Button>
          <Button
            onClick={() => {
              update.mutate({ id: file.id, data: { description: descText } })
              setDescOpen(false)
            }}
          >
            保存
          </Button>
        </div>
      </Dialog>
    </div>
  )
}

function ReaderBody({
  file,
  simplify,
  initialIndex,
  onIndexChange,
  rate,
  muted,
  onRateChange,
  onMutedChange,
}: {
  file: FileItem
  simplify: boolean
  initialIndex: number
  onIndexChange: (i: number) => void
  rate: number
  muted: boolean
  onRateChange: (r: number) => void
  onMutedChange: (m: boolean) => void
}) {
  switch (file.media_type) {
    case 'novel':
      return (
        <NovelReader
          fileId={file.id}
          isDocx={file.name.toLowerCase().endsWith('.docx')}
          simplify={simplify}
          initialIndex={initialIndex}
          onIndexChange={onIndexChange}
        />
      )
    case 'image':
    case 'animation':
      return <ImageViewer fileId={file.id} name={file.name} />
    case 'video':
      return (
        <VideoPlayer
          fileId={file.id}
          name={file.name}
          rate={rate}
          muted={muted}
          onRateChange={onRateChange}
          onMutedChange={onMutedChange}
        />
      )
    default:
      return <Hint>暂不支持预览此类型，请下载后查看。</Hint>
  }
}

function Hint({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
      {children}
    </div>
  )
}
