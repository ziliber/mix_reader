import * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
  FileImage, FileText, Film, Image as ImageIcon, RefreshCw,
  Search, Sparkles, Star, X,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Tabs } from '@/components/ui/tabs'
import {
  ACTIVE_TASK_STATUSES,
  useDeleteFile,
  useInfiniteFiles,
  useLibrary,
  useLibrarySyncStatus,
  useSyncLibrary,
  useUpdateFile,
} from '@/features/library/queries'
import { useFileContextMenu } from '@/features/library/useFileContextMenu'
import { IndexConfigSection } from '@/features/ai/IndexConfigSection'
import { BatchEnhanceDialog } from '@/features/ai/BatchEnhanceDialog'
import { ConvertDialog } from '@/features/convert/ConvertDialog'
import { CollectionPickerDialog } from '@/features/organization/CollectionPickerDialog'
import { TagManageDialog } from '@/features/organization/TagManageDialog'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import type { FileItem } from '@/lib/api'
import { defaultReaderSearch } from '@/lib/search'
import { formatSize, MEDIA_LABELS, MEDIA_TABS, cn } from '@/lib/utils'

const MEDIA_ICON: Record<string, React.ReactNode> = {
  novel: <FileText className="size-4" />,
  image: <ImageIcon className="size-4" />,
  animation: <FileImage className="size-4" />,
  video: <Film className="size-4" />,
  other: <FileText className="size-4" />,
}

export function LibraryPage() {
  const { libraryId } = useParams({ from: '/library/$libraryId' })
  const search = useSearch({ from: '/library/$libraryId' })
  const navigate = useNavigate({ from: '/library/$libraryId' })
  const queryClient = useQueryClient()
  const { data: library } = useLibrary(libraryId)
  const syncLib = useSyncLibrary()
  // 同步为异步任务：轮询该库最新的 scan_library 任务，实时展示进度与完成提示
  const { data: syncStatus } = useLibrarySyncStatus(libraryId)
  const syncTask = syncStatus?.latest ?? null
  const syncActive = !!syncTask && ACTIVE_TASK_STATUSES.includes(syncTask.status)
  const [syncDoneHint, setSyncDoneHint] = React.useState<string | null>(null)
  const update = useUpdateFile()
  const remove = useDeleteFile()
  const [keyword, setKeyword] = React.useState(search.q)
  const debounced = useDebouncedValue(keyword, 300)
  const [describeTarget, setDescribeTarget] = React.useState<FileItem | null>(null)
  const [renameTarget, setRenameTarget] = React.useState<FileItem | null>(null)
  const [deleteTarget, setDeleteTarget] = React.useState<FileItem | null>(null)
  const [tagTarget, setTagTarget] = React.useState<FileItem | null>(null)
  const [collectTarget, setCollectTarget] = React.useState<FileItem | null>(null)
  const [convertTarget, setConvertTarget] = React.useState<FileItem | null>(null)
  const [enhanceOpen, setEnhanceOpen] = React.useState(false)
  const [descText, setDescText] = React.useState('')
  const [renameText, setRenameText] = React.useState('')
  const [physical, setPhysical] = React.useState(false)

  // 同步任务进入终态（完成/失败）时：刷新列表与库信息，并显示轻提示几秒后自动消失。
  // 用 ref 记录上次已处理的任务 id+状态，避免同一终态被轮询重复触发。
  const handledTaskRef = React.useRef<string | null>(null)
  React.useEffect(() => {
    if (!syncTask) return
    const isActive = ACTIVE_TASK_STATUSES.includes(syncTask.status)
    const handled = `${syncTask.id}:${syncTask.status}`
    if (isActive || handledTaskRef.current === handled) return
    handledTaskRef.current = handled
    if (syncTask.status === 'succeeded') {
      setSyncDoneHint('同步完成')
      void queryClient.invalidateQueries({ queryKey: ['files'] })
      void queryClient.invalidateQueries({ queryKey: ['libraries'] })
    } else if (syncTask.status === 'failed') {
      setSyncDoneHint('同步失败，请查看任务中心')
    } else if (syncTask.status === 'cancelled') {
      setSyncDoneHint('已取消同步')
    }
    const t = setTimeout(() => setSyncDoneHint(null), 4000)
    return () => clearTimeout(t)
  }, [syncTask, queryClient])

  // 防抖后的关键字同步进 URL（P5）
  React.useEffect(() => {
    if (debounced !== search.q) {
      void navigate({ search: (prev) => ({ ...prev, q: debounced }), replace: true })
    }
  }, [debounced, search.q, navigate])

  const query = React.useMemo(
    () => ({
      library_id: libraryId,
      media_type: search.type === 'all' ? undefined : search.type,
      keyword: search.q || undefined,
      favorite: search.fav === '1' ? true : undefined,
      tag: search.tag || undefined,
      sort: search.sort,
      order: search.order,
    }),
    [libraryId, search.type, search.q, search.fav, search.tag, search.sort, search.order],
  )

  const { data, isLoading, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useInfiniteFiles(query)
  const files = React.useMemo(() => data?.pages.flatMap((p) => p.items) ?? [], [data])
  const total = data?.pages[0]?.total ?? 0

  const parentRef = React.useRef<HTMLDivElement>(null)
  const virtualizer = useVirtualizer({
    count: hasNextPage ? files.length + 1 : files.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 60,
    overscan: 8,
  })

  // 滚动到底自动续拉下一页
  const virtualItems = virtualizer.getVirtualItems()
  React.useEffect(() => {
    const last = virtualItems[virtualItems.length - 1]
    if (!last) return
    if (last.index >= files.length - 1 && hasNextPage && !isFetchingNextPage) {
      void fetchNextPage()
    }
  }, [virtualItems, files.length, hasNextPage, isFetchingNextPage, fetchNextPage])

  const onContextMenu = useFileContextMenu({
    onDescribe: (f) => {
      setDescribeTarget(f)
      setDescText(f.description ?? '')
    },
    onRename: (f) => {
      setRenameTarget(f)
      setRenameText(f.name)
    },
    onDelete: (f) => {
      setDeleteTarget(f)
      setPhysical(false)
    },
    onTag: (f) => setTagTarget(f),
    onCollect: (f) => setCollectTarget(f),
    onConvert: (f) => setConvertTarget(f),
  })

  const setSearch = (patch: Partial<typeof search>) =>
    void navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })

  return (
    <div className="flex h-full flex-col">
      {/* 工具栏 */}
      <div className="shrink-0 space-y-3 border-b p-3 md:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="mr-auto truncate text-lg font-semibold">
            {library?.name ?? '阅读库'}
            <span className="ml-2 text-xs font-normal text-muted-foreground">{total} 个文件</span>
          </h1>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => syncLib.mutate(libraryId)}
              disabled={syncLib.isPending}
              title="扫描阅读库目录，同步新增/变更文件"
            >
              <RefreshCw className={cn('size-4', (syncLib.isPending || syncActive) && 'animate-spin')} />
              <span className="hidden sm:inline">同步</span>
            </Button>
            {syncActive && (
              <span className="flex h-8 w-40 items-center gap-2 rounded-md border border-input bg-background px-2" title={syncTask?.stage ?? '正在同步'}>
                <span className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
                  <span
                    className="absolute inset-y-0 left-0 rounded-full bg-blue-500 transition-all"
                    style={{ width: `${Math.min(100, syncTask?.progress ?? 0)}%` }}
                  />
                </span>
                <span className="w-8 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                  {Math.round(syncTask?.progress ?? 0)}%
                </span>
              </span>
            )}
            {syncDoneHint && (
              <span className="h-8 rounded-md border px-2 text-xs leading-8 text-muted-foreground">
                {syncDoneHint}
              </span>
            )}
          </div>
          <IndexConfigSection libraryId={libraryId} />
          <Button variant="outline" size="sm" onClick={() => setEnhanceOpen(true)}>
            <Sparkles className="size-4" /> 批量AI
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Tabs
            value={search.type}
            onValueChange={(v) => setSearch({ type: v })}
            items={MEDIA_TABS}
          />
          <div className="relative ml-auto min-w-40 flex-1 sm:max-w-64">
            <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索文件名…"
              className="pl-8 pr-8"
            />
            {keyword && (
              <button
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                onClick={() => setKeyword('')}
              >
                <X className="size-4" />
              </button>
            )}
          </div>
          <Button
            variant={search.fav === '1' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setSearch({ fav: search.fav === '1' ? '0' : '1' })}
          >
            <Star className="size-4" /> 收藏
          </Button>
          <select
            value={`${search.sort}:${search.order}`}
            onChange={(e) => {
              const [sort, order] = e.target.value.split(':')
              setSearch({ sort: sort as typeof search.sort, order: order as typeof search.order })
            }}
            className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            aria-label="排序"
          >
            <option value="name:asc">名称 ↑</option>
            <option value="name:desc">名称 ↓</option>
            <option value="size:desc">大小 ↓</option>
            <option value="mtime:desc">修改时间 ↓</option>
            <option value="created_at:desc">入库时间 ↓</option>
          </select>
        </div>
      </div>

      {/* 虚拟滚动列表 */}
      <div ref={parentRef} className="min-h-0 flex-1 overflow-y-auto">
        {isLoading ? (
          <p className="p-6 text-sm text-muted-foreground">加载中…</p>
        ) : files.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
            <FileText className="size-8" />
            <p>没有匹配的文件。若刚建库，请先点击「同步」。</p>
          </div>
        ) : (
          <div style={{ height: virtualizer.getTotalSize(), position: 'relative', width: '100%' }}>
            {virtualItems.map((v) => {
              const isLoader = v.index > files.length - 1
              const f = files[v.index]
              return (
                <div
                  key={isLoader ? 'loader' : f.id}
                  className="absolute left-0 top-0 w-full px-2"
                  style={{ height: v.size, transform: `translateY(${v.start}px)` }}
                >
                  {isLoader ? (
                    <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                      {isFetchingNextPage ? '加载更多…' : '下拉加载更多'}
                    </div>
                  ) : (
                    <FileRow f={f} onContextMenu={onContextMenu} />
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* 描述 / 大纲 */}
      <Dialog
        open={!!describeTarget}
        onClose={() => setDescribeTarget(null)}
        title={`描述 / 剧情大纲 — ${describeTarget?.name ?? ''}`}
      >
        <textarea
          value={descText}
          onChange={(e) => setDescText(e.target.value)}
          rows={6}
          className="w-full rounded-md border border-input bg-background p-2 text-sm"
          placeholder="写点描述或剧情大纲…"
        />
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDescribeTarget(null)}>取消</Button>
          <Button
            onClick={() => {
              if (describeTarget)
                update.mutate({ id: describeTarget.id, data: { description: descText } })
              setDescribeTarget(null)
            }}
          >
            保存
          </Button>
        </div>
      </Dialog>

      {/* 重命名（仅改展示名，不动物理文件） */}
      <Dialog open={!!renameTarget} onClose={() => setRenameTarget(null)} title="重命名">
        <Input value={renameText} onChange={(e) => setRenameText(e.target.value)} />
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setRenameTarget(null)}>取消</Button>
          <Button
            onClick={() => {
              if (renameTarget && renameText.trim())
                update.mutate({ id: renameTarget.id, data: { name: renameText.trim() } })
              setRenameTarget(null)
            }}
          >
            保存
          </Button>
        </div>
      </Dialog>

      {/* 删除确认 */}
      <Dialog open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="删除文件">
        <p className="text-sm text-muted-foreground">
          确定删除「{deleteTarget?.name}」？默认仅移出索引、保留磁盘文件与已有副本。
        </p>
        <label className="mt-4 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={physical}
            onChange={(e) => setPhysical(e.target.checked)}
          />
          同时删除磁盘上的原文件（不可恢复）
        </label>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDeleteTarget(null)}>取消</Button>
          <Button
            variant="destructive"
            onClick={() => {
              if (deleteTarget) remove.mutate({ id: deleteTarget.id, physical })
              setDeleteTarget(null)
            }}
          >
            删除
          </Button>
        </div>
      </Dialog>

      {/* 打标签 */}
      {tagTarget && (
        <TagManageDialog
          open={!!tagTarget}
          onClose={() => setTagTarget(null)}
          target={{ target_type: 'file', target_id: tagTarget.id }}
          title={tagTarget.name}
        />
      )}

      {/* 加入收藏集合 */}
      {collectTarget && (
        <CollectionPickerDialog
          open={!!collectTarget}
          onClose={() => setCollectTarget(null)}
          target={{ target_type: 'file', target_id: collectTarget.id }}
          title={collectTarget.name}
        />
      )}

      {/* 格式转换 */}
      {convertTarget && (
        <ConvertDialog
          open={!!convertTarget}
          onClose={() => setConvertTarget(null)}
          file={convertTarget}
        />
      )}

      {/* AI 批量增强 */}
      <BatchEnhanceDialog
        libraryId={libraryId}
        open={enhanceOpen}
        onClose={() => setEnhanceOpen(false)}
      />
    </div>
  )
}

function FileRow({
  f,
  onContextMenu,
}: {
  f: FileItem
  onContextMenu: (e: React.MouseEvent, f: FileItem) => void
}) {
  const navigate = useNavigate()
  return (
    <div
      className="group flex h-full cursor-pointer items-center gap-3 rounded-md px-2 hover:bg-accent"
      onContextMenu={(e) => onContextMenu(e, f)}
      onClick={() =>
        void navigate({
          to: '/reader/$fileId',
          params: { fileId: f.id },
          search: defaultReaderSearch,
        })
      }
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-secondary text-muted-foreground">
        {MEDIA_ICON[f.media_type]}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">
          {f.name}
          {f.copy_count > 0 && (
            <sup className="ml-0.5 text-xs text-primary">{f.copy_count}</sup>
          )}
          {f.favorite && <Star className="ml-1 inline size-3 fill-amber-400 text-amber-400" />}
        </p>
        <p className="truncate text-xs text-muted-foreground">{f.path}</p>
      </div>
      <Badge variant="secondary" className="hidden shrink-0 sm:inline-flex">
        {MEDIA_LABELS[f.media_type]}
      </Badge>
      <span className="hidden w-20 shrink-0 text-right text-xs text-muted-foreground md:block">
        {formatSize(f.size)}
      </span>
    </div>
  )
}
