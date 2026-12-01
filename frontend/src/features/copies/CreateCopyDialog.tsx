import * as React from 'react'

import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useCreateCopy } from '@/features/copies/queries'
import type { CopyKind } from '@/lib/api'

export interface CreateCopyIntent {
  sourceType: 'file' | 'copy'
  sourceId: string
  kind: CopyKind
  params: Record<string, unknown>
  defaultTitle: string
}

/** 统一创建副本入口：小说选段 / 图片编辑 / 视频编辑 / 基于副本再建。 */
export function CreateCopyDialog({
  intent,
  onClose,
  onCreated,
}: {
  intent: CreateCopyIntent | null
  onClose: () => void
  onCreated?: (id: string) => void
}) {
  const [title, setTitle] = React.useState('')
  const [description, setDescription] = React.useState('')
  const create = useCreateCopy()

  React.useEffect(() => {
    if (intent) {
      setTitle(intent.defaultTitle)
      setDescription('')
    }
  }, [intent])

  const submit = async () => {
    if (!intent || !title.trim()) return
    const detail = await create.mutateAsync({
      source_type: intent.sourceType,
      source_id: intent.sourceId,
      kind: intent.kind,
      title: title.trim(),
      description: description.trim() || undefined,
      params: intent.params,
    })
    onCreated?.(detail.id)
    onClose()
  }

  return (
    <Dialog open={!!intent} onClose={onClose} title="建立副本（不改动原文件）">
      <div className="space-y-3 text-sm">
        <label className="flex flex-col gap-1.5">
          标题
          <Input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
        </label>
        <label className="flex flex-col gap-1.5">
          描述（可选）
          <Input value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <div className="rounded-md bg-muted/60 p-2 text-xs text-muted-foreground">
          <p>来源：{intent?.sourceType === 'file' ? '原文件' : '已有副本（参数将自动合并）'}</p>
          <p className="mt-1 truncate">参数：{intent ? JSON.stringify(intent.params) : ''}</p>
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose}>取消</Button>
          <Button onClick={() => void submit()} disabled={create.isPending || !title.trim()}>
            {create.isPending ? '创建中…' : '创建副本'}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
