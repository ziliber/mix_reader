import * as React from 'react'
import {
  ChevronDown, ChevronRight, Copy, Layers, Star, Trash2, X,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useDeleteCopy, useRootCopies, useUpdateCopy } from '@/features/copies/queries'
import type { CopyItem, CopyKind } from '@/lib/api'
import { cn } from '@/lib/utils'

const KIND_LABEL: Record<CopyKind, string> = {
  novel_excerpt: '选段',
  novel_format: '格式',
  image_edit: '图片编辑',
  video_edit: '视频编辑',
  format_convert: '格式转换',
}

interface Props {
  fileId: string
  activeCopyId: string
  onSelect: (id: string) => void
  onClose: () => void
  onCreateChild: (parent: CopyItem) => void
}

/** 阅读器侧栏：列出该原件的全部后代副本，支持切换 / 收藏 / 基于副本再建 / 删除。 */
export function CopySidebar({
  fileId, activeCopyId, onSelect, onClose, onCreateChild,
}: Props) {
  const { data, isLoading } = useRootCopies(fileId)
  const update = useUpdateCopy()
  const remove = useDeleteCopy()
  const copies = data?.items ?? []

  return (
    <div className="flex h-full w-64 shrink-0 flex-col border-l bg-card md:w-72">
      <div className="flex h-11 shrink-0 items-center gap-2 border-b px-3">
        <Layers className="size-4" />
        <span className="text-sm font-medium">副本</span>
        <Badge variant="secondary" className="ml-1">{copies.length}</Badge>
        <Button variant="ghost" size="icon" className="ml-auto" onClick={onClose} aria-label="关闭副本栏">
          <X className="size-4" />
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {isLoading ? (
          <p className="p-3 text-xs text-muted-foreground">加载中…</p>
        ) : copies.length === 0 ? (
          <p className="p-3 text-xs leading-relaxed text-muted-foreground">
            还没有副本。选中小说文字、调整图片或视频参数后，用右键菜单「建立副本」保存。
          </p>
        ) : (
          <ul className="space-y-1">
            {copies.map((c) => (
              <CopyRow
                key={c.id}
                copy={c}
                active={c.id === activeCopyId}
                onSelect={() => onSelect(c.id)}
                onFavorite={() =>
                  update.mutate({ id: c.id, data: { favorite: !c.favorite } })
                }
                onCreateChild={() => onCreateChild(c)}
                onDelete={() => remove.mutate(c.id)}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

function CopyRow({
  copy, active, onSelect, onFavorite, onCreateChild, onDelete,
}: {
  copy: CopyItem
  active: boolean
  onSelect: () => void
  onFavorite: () => void
  onCreateChild: () => void
  onDelete: () => void
}) {
  const [expanded, setExpanded] = React.useState(false)
  return (
    <li
      className={cn(
        'group rounded-md border px-2 py-1.5 text-sm transition-colors',
        active ? 'border-primary bg-primary/5' : 'hover:bg-accent',
      )}
    >
      <div className="flex items-center gap-1">
        <button
          className="text-muted-foreground hover:text-foreground"
          onClick={() => setExpanded((v) => !v)}
          aria-label="展开"
        >
          {expanded ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
        </button>
        <button className="min-w-0 flex-1 truncate text-left" onClick={onSelect}>
          {copy.title}
          {copy.favorite && <Star className="ml-1 inline size-3 fill-amber-400 text-amber-400" />}
        </button>
      </div>
      <div className="mt-1 flex items-center gap-1 pl-4 text-xs text-muted-foreground">
        <Badge variant="outline" className="px-1 py-0">{KIND_LABEL[copy.kind]}</Badge>
        {copy.child_count > 0 && <span>子副本 {copy.child_count}</span>}
        <span className="ml-auto flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
          <button className="rounded p-1 hover:bg-accent" onClick={onFavorite} title="收藏">
            <Star className="size-3" />
          </button>
          <button className="rounded p-1 hover:bg-accent" onClick={onCreateChild} title="基于此副本再建">
            <Copy className="size-3" />
          </button>
          <button className="rounded p-1 text-destructive hover:bg-destructive/10" onClick={onDelete} title="删除副本">
            <Trash2 className="size-3" />
          </button>
        </span>
      </div>
      {expanded && (
        <div className="mt-1.5 rounded bg-muted/60 p-1.5 pl-4 text-xs text-muted-foreground">
          <p>来源：{copy.source_type === 'file' ? '原文件' : '另一副本'}</p>
          {copy.description && <p className="mt-0.5">描述：{copy.description}</p>}
          <p className="mt-0.5 truncate">参数：{JSON.stringify(copy.params).slice(0, 60)}…</p>
        </div>
      )}
    </li>
  )
}
