import * as React from 'react'

import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import {
  useCreateFavorite,
  useRemoveFavorite,
  useUpdateFavorite,
} from '@/features/organization/queries'
import type { Favorite, TargetType } from '@/lib/api'

/** 收藏对话框：新建（填描述）或编辑既有收藏（改描述 / 取消收藏）。 */
export function FavoriteDialog({
  open,
  onClose,
  target,
  title,
  existing,
}: {
  open: boolean
  onClose: () => void
  target: { target_type: TargetType; target_id: string }
  title: string
  /** 传入已有收藏记录 → 编辑模式；否则 → 新建模式。 */
  existing: Favorite | null
}) {
  const [note, setNote] = React.useState('')
  const isEdit = !!existing

  const create = useCreateFavorite()
  const update = useUpdateFavorite()
  const remove = useRemoveFavorite()

  React.useEffect(() => {
    if (open) setNote(existing?.note ?? '')
  }, [open, existing])

  const closeAnd = (fn?: () => void) => () => {
    fn?.()
    onClose()
  }

  const submit = () => {
    const payload = { ...target, note: note || null }
    if (isEdit) {
      void update.mutate({ target, note: note || null }, { onSettled: onClose })
    } else {
      void create.mutate(payload, { onSettled: onClose })
    }
  }

  const removeFav = closeAnd(() => void remove.mutate(target))

  return (
    <Dialog open={open} onClose={onClose} title={isEdit ? '编辑收藏' : '新建收藏'}>
      <div className="space-y-3">
        <p className="truncate text-sm text-muted-foreground" title={title}>{title}</p>
        <label className="block space-y-1.5">
          <span className="text-xs text-muted-foreground">收藏描述（可选）</span>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="给这份收藏写点描述，方便日后找到它…"
            rows={3}
            autoFocus
            className="w-full resize-none rounded-md border bg-transparent p-2 text-sm outline-none focus:ring-2 focus:ring-ring"
          />
        </label>
        <div className="flex items-center justify-end gap-2 pt-1">
          {isEdit && (
            <Button variant="ghost" className="mr-auto text-destructive hover:text-destructive" onClick={removeFav}>
              取消收藏
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>取消</Button>
          <Button onClick={submit} disabled={create.isPending || update.isPending}>
            {isEdit ? '保存' : '收藏'}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}