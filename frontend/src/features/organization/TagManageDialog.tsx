import * as React from 'react'
import { Plus, X } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  useAttachTag,
  useCreateTag,
  useTags,
} from '@/features/organization/queries'
import type { TagTarget } from '@/lib/api'

/** 标签管理对话框：给某个 file/copy 打标（自动去重），支持新建标签。 */
export function TagManageDialog({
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
  const { data: tagList } = useTags()
  const attach = useAttachTag()
  const create = useCreateTag()
  const [name, setName] = React.useState('')
  const [newTag, setNewTag] = React.useState(false)

  React.useEffect(() => {
    if (open) {
      setName('')
      setNewTag(false)
    }
  }, [open])

  if (!open) return null

  const doAttach = (tagId: string) => {
    void attach.mutate(
      { tagId, target },
      {
        onSuccess: () => onClose(),
        onError: (/* 重复打标由后端返回 409，忽略即可 */) => onClose(),
      },
    )
  }

  return (
    <Dialog open={open} onClose={onClose} title={`标签 — ${title}`}>
      <p className="mb-2 text-xs text-muted-foreground">选择一个标签打标（重复会自动忽略）。</p>
      <div className="flex max-h-56 flex-wrap gap-2 overflow-y-auto">
        {(tagList?.items ?? []).map((tag) => (
          <Badge
            key={tag.id}
            variant="outline"
            className="cursor-pointer select-none py-1 hover:bg-accent"
            style={tag.color ? { borderColor: tag.color } : undefined}
            onClick={() => doAttach(tag.id)}
          >
            {tag.name}
          </Badge>
        ))}
        {!newTag && (
          <Badge
            variant="outline"
            className="cursor-pointer gap-1 py-1 text-muted-foreground hover:bg-accent"
            onClick={() => setNewTag(true)}
          >
            <Plus className="size-3" /> 新建标签
          </Badge>
        )}
      </div>

      {newTag && (
        <div className="mt-3 flex gap-2">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="标签名"
            className="flex-1"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Enter' && name.trim()) {
                void create.mutate(
                  { name: name.trim() },
                  {
                    onSuccess: (tag) => {
                      doAttach(tag.id)
                      setName('')
                      setNewTag(false)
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
                  onSuccess: (tag) => {
                    doAttach(tag.id)
                    setName('')
                    setNewTag(false)
                  },
                },
              )
            }}
          >
            创建并打标
          </Button>
        </div>
      )}

      <div className="mt-4 flex items-center justify-end gap-2">
        <Button variant="ghost" onClick={() => setNewTag(false)}>
          取消
        </Button>
        <Button variant="ghost" onClick={onClose}>
          <X className="mr-1 size-3" /> 关闭
        </Button>
      </div>
    </Dialog>
  )
}