import * as React from 'react'
import { Plus } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  useAddCollectionItem,
  useCollections,
  useCreateCollection,
} from '@/features/organization/queries'
import type { TagTarget } from '@/lib/api'

/** 收藏集合选择器：把某个 file/copy 加入已有集合，或新建集合并加入。 */
export function CollectionPickerDialog({
  open,
  onClose,
  target,
  title,
}: {
  open: boolean
  onClose: () => void
  target: TagTarget
  title: string
}) {
  const { data: collections } = useCollections()
  const create = useCreateCollection()
  const addItem = useAddCollectionItem()
  const [name, setName] = React.useState('')
  const [newCol, setNewCol] = React.useState(false)

  React.useEffect(() => {
    if (open) {
      setName('')
      setNewCol(false)
    }
  }, [open])

  if (!open) return null

  const doAdd = (id: string) => {
    void addItem.mutate(
      { id, target },
      {
        onSuccess: () => onClose(),
        onError: () => onClose(), // 重复加入后端 409，忽略即可
      },
    )
  }

  return (
    <Dialog open={open} onClose={onClose} title={`加入收藏集合 — ${title}`}>
      <div className="space-y-1">
        {(collections ?? []).map((c) => (
          <button
            key={c.id}
            className="flex w-full cursor-pointer items-center justify-between rounded-md border px-3 py-2 text-left hover:bg-accent"
            onClick={() => doAdd(c.id)}
          >
            <span className="text-sm font-medium">{c.name}</span>
            <span className="text-xs text-muted-foreground">{c.item_count} 项</span>
          </button>
        ))}
        {!newCol && (
          <button
            className="flex w-full cursor-pointer items-center gap-2 rounded-md border border-dashed px-3 py-2 text-sm text-muted-foreground hover:bg-accent"
            onClick={() => setNewCol(true)}
          >
            <Plus className="size-4" /> 新建集合
          </button>
        )}
      </div>

      {newCol && (
        <div className="mt-3 flex gap-2">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="集合名称"
            className="flex-1"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Enter' && name.trim()) {
                void create.mutate(
                  { name: name.trim() },
                  {
                    onSuccess: (c) => doAdd(c.id),
                    onSettled: () => {
                      setName('')
                      setNewCol(false)
                    },
                  },
                )
              }
            }}
          />
          <Button
            size="sm"
            disabled={!name.trim()}
            onClick={() => {
              void create.mutate(
                { name: name.trim() },
                {
                  onSuccess: (c) => doAdd(c.id),
                  onSettled: () => {
                    setName('')
                    setNewCol(false)
                  },
                },
              )
            }}
          >
            新建并加入
          </Button>
        </div>
      )}
    </Dialog>
  )
}