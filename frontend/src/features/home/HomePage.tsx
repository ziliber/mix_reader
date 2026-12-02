import * as React from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { FolderOpen, FolderSearch, HardDrive, Plus, RefreshCw, Server, Trash2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useCreateLibrary, useDeleteLibrary, useLibraries, useSyncLibrary } from '@/features/library/queries'
import { DirBrowserDialog } from '@/features/home/DirBrowserDialog'
import type { Library } from '@/lib/api'
import { defaultLibrarySearch } from '@/lib/search'
import { cn } from '@/lib/utils'

const PROTOCOL_ICON: Record<string, React.ReactNode> = {
  local: <HardDrive className="size-5" />,
  smb: <Server className="size-5" />,
  webdav: <FolderOpen className="size-5" />,
}

export function HomePage() {
  const { data: libraries = [], isLoading } = useLibraries()
  const createLib = useCreateLibrary()
  const deleteLib = useDeleteLibrary()
  const syncLib = useSyncLibrary()
  const navigate = useNavigate()
  const [open, setOpen] = React.useState(false)
  const [browseOpen, setBrowseOpen] = React.useState(false)
  const [name, setName] = React.useState('')
  const [rootUri, setRootUri] = React.useState('')
  const [protocol, setProtocol] = React.useState('local')
  const [toDelete, setToDelete] = React.useState<Library | null>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !rootUri.trim()) return
    const lib = await createLib.mutateAsync({
      name: name.trim(),
      root_uri: rootUri.trim(),
      protocol,
    })
    setOpen(false)
    setName('')
    setRootUri('')
    void navigate({
      to: '/library/$libraryId',
      params: { libraryId: lib.id },
      search: defaultLibrarySearch,
    })
  }

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6">
      <div className="mx-auto max-w-5xl">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">阅读库</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              以目录为单位建立阅读库，支持本地文件夹、SMB 与 WebDAV。
            </p>
          </div>
          <Button onClick={() => setOpen(true)}>
            <Plus className="size-4" /> 新建阅读库
          </Button>
        </div>

        {isLoading ? (
          <p className="text-sm text-muted-foreground">加载中…</p>
        ) : libraries.length === 0 ? (
          <Card className="flex flex-col items-center gap-3 p-12 text-center">
            <FolderOpen className="size-10 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">还没有阅读库，点击右上角新建一个。</p>
          </Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {libraries.map((lib) => (
              <Card key={lib.id} className="group relative p-4 transition-colors hover:border-primary/50">
                <Link
                  to="/library/$libraryId"
                  params={{ libraryId: lib.id }}
                  search={defaultLibrarySearch}
                  className="block"
                >
                  <div className="mb-3 flex items-center gap-2">
                    <span className="flex size-9 items-center justify-center rounded-md bg-secondary">
                      {PROTOCOL_ICON[lib.protocol] ?? <FolderOpen className="size-5" />}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-medium">{lib.name}</p>
                      <p className="text-xs text-muted-foreground">{lib.protocol.toUpperCase()}</p>
                    </div>
                  </div>
                  <p className="truncate text-xs text-muted-foreground" title={lib.root_uri}>
                    {lib.root_uri}
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {lib.last_synced_at
                      ? `上次同步 ${new Date(lib.last_synced_at).toLocaleString()}`
                      : '尚未同步'}
                  </p>
                </Link>
                <div className="absolute right-2 top-2 flex items-center gap-0.5">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="opacity-0 transition-opacity group-hover:opacity-100"
                    aria-label="同步"
                    title="同步"
                    onClick={() => syncLib.mutate(lib.id)}
                    disabled={syncLib.isPending}
                  >
                    <RefreshCw className={cn('size-4', syncLib.isPending && 'animate-spin')} />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="opacity-0 transition-opacity group-hover:opacity-100 hover:text-red-500"
                    aria-label="删除阅读库"
                    title="删除阅读库"
                    onClick={() => setToDelete(lib)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Dialog open={open} onClose={() => setOpen(false)} title="新建阅读库">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-sm">
            名称
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="我的小说库" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            根目录（本地绝对路径或 fsspec URI）
            <div className="flex gap-2">
              <Input
                value={rootUri}
                onChange={(e) => setRootUri(e.target.value)}
                placeholder="C:/books 或 /mnt/books"
                className="flex-1"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => setBrowseOpen(true)}
                title="浏览目录"
              >
                <FolderSearch className="size-4" /> 浏览
              </Button>
            </div>
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            协议
            <select
              value={protocol}
              onChange={(e) => setProtocol(e.target.value)}
              className="h-9 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="local">本地文件夹</option>
              <option value="smb">SMB</option>
              <option value="webdav">WebDAV</option>
            </select>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              取消
            </Button>
            <Button type="submit" disabled={createLib.isPending}>
              {createLib.isPending ? '创建中…' : '创建'}
            </Button>
          </div>
        </form>
      </Dialog>

      <DirBrowserDialog
        open={browseOpen}
        onClose={() => setBrowseOpen(false)}
        protocol={(protocol as 'local' | 'smb' | 'webdav')}
        onSelect={(path) => {
          setRootUri(path)
          setBrowseOpen(false)
        }}
      />

      {/* 删除阅读库确认 */}
      <Dialog open={!!toDelete} onClose={() => setToDelete(null)} title="删除阅读库">
        <p className="text-sm text-muted-foreground">
          确定删除阅读库「{toDelete?.name}」吗？这只会移除其记录与索引，<span className="font-medium text-foreground">不会删除磁盘上的原始文件</span>。
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setToDelete(null)}>取消</Button>
          <Button
            variant="destructive"
            disabled={deleteLib.isPending}
            onClick={() => {
              if (!toDelete) return
              deleteLib.mutate(toDelete.id, { onSuccess: () => setToDelete(null) })
            }}
          >
            {deleteLib.isPending ? '删除中…' : '删除'}
          </Button>
        </div>
      </Dialog>
    </div>
  )
}
