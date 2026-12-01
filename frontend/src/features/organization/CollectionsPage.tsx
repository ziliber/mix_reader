import * as React from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Bookmark, Trash2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  useDeleteCollection,
  useRemoveCollectionItem,
  useCollections,
  useCreateCollection,
  useCollectionItems,
} from '@/features/organization/queries'
import { defaultReaderSearch } from '@/lib/search'

function navigateTo(navigate: ReturnType<typeof useNavigate>, targetType: 'file' | 'copy', id: string) {
  if (targetType === 'file') {
    void navigate({ to: '/reader/$fileId', params: { fileId: id }, search: defaultReaderSearch })
  }
  // copy：暂不支持直接定位到副本阅读器，仍跳原文件入口（由阅读器内选择副本）
}

function CollectionPanel({ id }: { id: string }) {
  const navigate = useNavigate()
  const { data: items } = useCollectionItems(id)
  const removeItem = useRemoveCollectionItem()

  return (
    <ul className="space-y-1">
      {(items ?? []).length === 0 ? (
        <li className="text-xs text-muted-foreground">空集合</li>
      ) : (
        (items ?? []).map((it) => (
          <li
            key={it.id}
            className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent"
            onClick={() => navigateTo(navigate, it.target_type, it.target_id)}
          >
            <Bookmark className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate">{it.title ?? '(已删除)'}</span>
            {it.target_type === 'copy' && (
              <span className="shrink-0 text-xs text-muted-foreground">副本</span>
            )}
            <button
              className="rounded p-0.5 text-muted-foreground hover:text-danger"
              onClick={(e) => {
                e.stopPropagation()
                void removeItem.mutate({ id, target: { target_type: it.target_type, target_id: it.target_id } })
              }}
              aria-label="移出集合"
            >
              <Trash2 className="size-3.5" />
            </button>
          </li>
        ))
      )}
    </ul>
  )
}

export function CollectionsPage() {
  const { data: collections } = useCollections()
  const create = useCreateCollection()
  const remove = useDeleteCollection()
  const [open, setOpen] = React.useState(false)
  const [name, setName] = React.useState('')
  const [expanded, setExpanded] = React.useState<Record<string, boolean>>({})

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6">
      <div className="mx-auto max-w-3xl">
        <div className="mb-4 flex items-center gap-2">
          <h1 className="mr-auto text-xl font-bold">收藏集合</h1>
          <Button size="sm" onClick={() => { setName(''); setOpen(true) }}>
            新建集合
          </Button>
        </div>

        {(collections ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">还没有收藏集合。可在文件右键菜单「加入收藏集合」创建。</p>
        ) : (
          <div className="space-y-2">
            {(collections ?? []).map((c) => (
              <div key={c.id} className="rounded-lg border">
                <div
                  className="flex cursor-pointer items-center gap-2 p-3"
                  onClick={() => setExpanded((p) => ({ ...p, [c.id]: !p[c.id] }))}
                >
                  <span className="font-medium">{c.name}</span>
                  <span className="text-xs text-muted-foreground">{c.item_count} 项</span>
                  <button
                    className="ml-auto rounded p-1 text-muted-foreground hover:text-danger"
                    onClick={(e) => {
                      e.stopPropagation()
                      if (window.confirm(`删除收藏集合「${c.name}」？`)) void remove.mutate(c.id)
                    }}
                    aria-label="删除集合"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
                {expanded[c.id] && (
                  <div className="border-t p-2">
                    <CollectionPanel id={c.id} />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <Dialog open={open} onClose={() => setOpen(false)} title="新建收藏集合">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="集合名称"
          autoFocus
          onKeyDown={(e) => {
            if (e.key === 'Enter' && name.trim()) {
              void create.mutate(
                { name: name.trim() },
                { onSettled: () => { setOpen(false); setName('') } },
              )
            }
          }}
        />
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)}>取消</Button>
          <Button
            disabled={!name.trim()}
            onClick={() => {
              void create.mutate(
                { name: name.trim() },
                { onSettled: () => { setOpen(false); setName('') } },
              )
            }}
          >
            创建
          </Button>
        </div>
      </Dialog>
    </div>
  )
}