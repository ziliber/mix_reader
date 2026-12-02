import * as React from 'react'
import { useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { ChevronRight, FileText, Film, Folder, FolderOpen, HardDrive, Image as ImageIcon, RefreshCw, Search, Sparkles, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  useDeleteFile,
  useEnsureFile,
  useLibrary,
  useLibraryTree,
  useSyncLibrary,
  useUpdateFile,
} from '@/features/library/queries'
import { useFileContextMenu } from '@/features/library/useFileContextMenu'
import { IndexConfigSection } from '@/features/ai/IndexConfigSection'
import { BatchEnhanceDialog } from '@/features/ai/BatchEnhanceDialog'
import { ConvertDialog } from '@/features/convert/ConvertDialog'
import type { FileItem, TreeFile } from '@/lib/api'
import { defaultReaderSearch } from '@/lib/search'
import { cn, formatSize } from '@/lib/utils'

const MEDIA_ICON: Record<string, React.ReactNode> = {
  novel: <FileText className="size-4" />,
  image: <ImageIcon className="size-4" />,
  animation: <Film className="size-4" />,
  video: <Film className="size-4" />,
  other: <FileText className="size-4" />,
}

export function LibraryPage() {
  const { libraryId } = useParams({ from: '/library/$libraryId' })
  const search = useSearch({ from: '/library/$libraryId' })
  const navigate = useNavigate({ from: '/library/$libraryId' })
  const { data: library } = useLibrary(libraryId)
  const syncLib = useSyncLibrary()
  const update = useUpdateFile()
  const remove = useDeleteFile()
  const ensureFile = useEnsureFile(libraryId, search.path)
  const { data: tree, isLoading } = useLibraryTree(libraryId, search.path)

  const [keyword, setKeyword] = React.useState('')
  const [deleteTarget, setDeleteTarget] = React.useState<TreeFile | null>(null)
  const [renameTarget, setRenameTarget] = React.useState<TreeFile | null>(null)
  const [renameText, setRenameText] = React.useState('')
  const [convertTarget, setConvertTarget] = React.useState<TreeFile | null>(null)
  const [enhanceOpen, setEnhanceOpen] = React.useState(false)
  const [physical, setPhysical] = React.useState(false)

  const setPath = (path: string) => {
    setKeyword('')
    void navigate({ search: (prev) => ({ ...prev, path }), replace: true })
  }

  /** 打开文件：已入库直接用 file_id；未入库先按需入库再打开。 */
  const openFile = (f: TreeFile) => {
    const go = (fileId: string) =>
      void navigate({
        to: '/reader/$fileId',
        params: { fileId },
        search: defaultReaderSearch,
      })
    if (f.file_id) {
      go(f.file_id)
      return
    }
    ensureFile.mutate(f.path, { onSuccess: (r) => go(r.file_id) })
  }

  // 已入库文件的完整右键（收藏/标签/副本/转换/删除等）——构造 FileItem 桥接
  const onContextMenu = useFileContextMenu({
    onDelete: (f) => {
      setDeleteTarget(f as unknown as TreeFile)
      setPhysical(false)
    },
    onRename: (f) => {
      setRenameTarget(f as unknown as TreeFile)
      setRenameText(f.name)
    },
    onConvert: (f) => setConvertTarget(f as unknown as TreeFile),
  })

  /** 把已入库的 TreeFile 桥接成 FileItem，供右键菜单使用。 */
  const bridgeFile = (f: TreeFile): FileItem | null => {
    if (!f.file_id) return null
    return {
      id: f.file_id,
      library_id: libraryId,
      path: f.path,
      name: f.name,
      media_type: f.media_type as FileItem['media_type'],
      mime_type: null,
      size: f.size,
      mtime: null,
      content_hash: null,
      description: null,
      favorite: false,
      missing: f.missing,
      simplify: false,
      copy_count: 0,
      created_at: '',
      updated_at: '',
    }
  }

  const handleContext = (e: React.MouseEvent, f: TreeFile) => {
    const item = bridgeFile(f)
    if (item) onContextMenu(e, item)
  }

  // 面包屑
  const crumbs = search.path ? search.path.split('/').filter(Boolean) : []
  const crumbsPath = (i: number) => crumbs.slice(0, i + 1).join('/')

  // 前端按名称过滤当前目录文件
  const kw = keyword.trim().toLowerCase()
  const dirs = tree?.dirs ?? []
  const files = (tree?.files ?? []).filter((f) => !kw || f.name.toLowerCase().includes(kw))

  return (
    <div className="flex h-full flex-col">
      {/* 工具栏 */}
      <div className="shrink-0 border-b p-3 md:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="mr-auto truncate text-lg font-semibold">{library?.name ?? '阅读库'}</h1>
          <Button
            variant="outline"
            size="sm"
            onClick={() => syncLib.mutate(libraryId)}
            disabled={syncLib.isPending}
            title="扫描整个阅读库并入库（用于支持搜索/索引/RAG）"
          >
            <RefreshCw className={cn('size-4', syncLib.isPending && 'animate-spin')} />
            <span className="hidden sm:inline">同步入库</span>
          </Button>
          <IndexConfigSection libraryId={libraryId} />
          <Button variant="outline" size="sm" onClick={() => setEnhanceOpen(true)}>
            <Sparkles className="size-4" /> 批量AI
          </Button>
        </div>

        {/* 面包屑 + 过滤 */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <nav className="flex min-w-0 items-center gap-0.5 text-sm text-muted-foreground">
            <button
              className="flex min-w-0 items-center gap-1 rounded px-1.5 py-0.5 hover:bg-accent hover:text-foreground"
              onClick={() => setPath('')}
            >
              <HardDrive className="size-3.5 shrink-0" />
              <span className="max-w-40 truncate">{library?.name ?? '根目录'}</span>
            </button>
            {crumbs.map((c, i) => (
              <React.Fragment key={i}>
                <ChevronRight className="size-3.5 shrink-0" />
                <button
                  className="max-w-40 truncate rounded px-1.5 py-0.5 hover:bg-accent hover:text-foreground"
                  onClick={() => setPath(crumbsPath(i))}
                >
                  {c}
                </button>
              </React.Fragment>
            ))}
          </nav>
          <div className="relative ml-auto min-w-40 flex-1 sm:max-w-56">
            <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="过滤当前目录…"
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
        </div>
      </div>

      {/* 目录树主体 */}
      <div className="min-h-0 flex-1 overflow-y-auto p-1.5 md:p-2">
        {isLoading ? (
          <p className="p-6 text-sm text-muted-foreground">加载中…</p>
        ) : (tree?.dirs.length === 0 && files.length === 0) ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
            <FolderOpen className="size-8" />
            <p>当前目录为空。</p>
          </div>
        ) : (
          <div className="space-y-px">
            {/* 子目录 */}
            {dirs.map((d) => (
              <button
                key={d}
                className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left hover:bg-accent"
                onClick={() => setPath(search.path ? `${search.path}/${d}` : d)}
              >
                <Folder className="size-4 shrink-0 text-amber-500" />
                <span className="truncate text-sm font-medium">{d}</span>
                <span className="ml-auto text-xs text-muted-foreground">目录</span>
              </button>
            ))}

            {/* 文件 */}
            {files.map((f) => (
              <div
                key={`${f.path}:${f.name}`}
                className="group flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-accent"
                onClick={() => openFile(f)}
                onContextMenu={(e) => handleContext(e, f)}
              >
                <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-secondary text-muted-foreground">
                  {MEDIA_ICON[f.media_type] ?? <FileText className="size-4" />}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm">{f.name}</span>
                {!f.file_id && (
                  <span
                    className="shrink-0 text-[10px] text-muted-foreground/70"
                    title="点击打开后会自动登记，之后可用收藏/标签等"
                  >
                    未登记
                  </span>
                )}
                <span className="hidden w-16 shrink-0 text-right text-xs text-muted-foreground sm:block">
                  {formatSize(f.size)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 重命名（仅已入库文件改展示名） */}
      <Dialog open={!!renameTarget} onClose={() => setRenameTarget(null)} title="重命名">
        <Input value={renameText} onChange={(e) => setRenameText(e.target.value)} />
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setRenameTarget(null)}>取消</Button>
          <Button
            onClick={() => {
              const t = renameTarget
              if (t?.file_id && renameText.trim())
                update.mutate({ id: t.file_id, data: { name: renameText.trim() } })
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
          确定删除「{deleteTarget?.name}」？默认仅移出登记（不删磁盘文件）。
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
              const t = deleteTarget
              if (t?.file_id) remove.mutate({ id: t.file_id, physical })
              setDeleteTarget(null)
            }}
          >
            删除
          </Button>
        </div>
      </Dialog>

      {/* 格式转换 */}
      {convertTarget && (
        <ConvertDialog
          open={!!convertTarget}
          onClose={() => setConvertTarget(null)}
          file={convertTarget as unknown as FileItem}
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