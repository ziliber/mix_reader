import * as React from 'react'
import { Sparkles } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { useAIConfigs, useEnhance } from '@/features/ai/queries'

const KINDS: { value: string; label: string; desc: string }[] = [
  { value: 'tag', label: '批量打标签', desc: '为文本生成 3-8 个标签并自动打上' },
  { value: 'describe', label: '批量写描述', desc: '概括文本内容写入描述字段' },
  { value: 'outline', label: '批量生成大纲', desc: '生成剧情大纲（写入描述，前置[大纲]）' },
]

/** 批量 AI 增强对话框：对当前阅读库的全部文本执行打标签/描述/大纲（后台任务）。 */
export function BatchEnhanceDialog({
  libraryId,
  open,
  onClose,
  fileIds,
}: {
  libraryId: string
  open: boolean
  onClose: () => void
  fileIds?: string[]
}) {
  const enh = useEnhance()
  const { data: chatConfigs } = useAIConfigs()
  const [kind, setKind] = React.useState('tag')
  const [cfgId, setCfgId] = React.useState('')
  const chatList = (chatConfigs ?? []).filter((c) => c.purpose === 'chat')

  React.useEffect(() => {
    if (open && !cfgId && chatList.length) setCfgId(chatList[0].id)
  }, [open, cfgId, chatList])

  return (
    <Dialog open={open} onClose={onClose} title="AI 批量增强">
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          {fileIds?.length
            ? `将处理选中的 ${fileIds.length} 个文件（后台任务）`
            : '将处理当前阅读库的全部文本（后台任务）'}
        </p>

        {chatList.length === 0 ? (
          <p className="text-sm text-amber-600">请先在「AI / 索引」页配置对话（chat）模型。</p>
        ) : (
          <>
            <div className="space-y-1.5">
              {KINDS.map((k) => (
                <button
                  key={k.value}
                  className={`flex w-full rounded-md border px-3 py-2 text-left ${kind === k.value ? 'border-primary bg-primary/5' : 'hover:bg-accent'}`}
                  onClick={() => setKind(k.value)}
                >
                  <span className="text-sm font-medium">{k.label}</span>
                  <span className="ml-auto text-xs text-muted-foreground">{k.desc}</span>
                </button>
              ))}
            </div>
            <select
              value={cfgId}
              onChange={(e) => setCfgId(e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
              aria-label="对话模型"
            >
              {chatList.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </>
        )}

        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>取消</Button>
          <Button
            disabled={chatList.length === 0 || enh.isPending}
            onClick={() => {
              void enh.mutate(
                { libraryId, kind, file_ids: fileIds, config_id: cfgId || undefined },
                { onSettled: onClose },
              )
            }}
          >
            <Sparkles className="mr-1 size-4" /> 开始
          </Button>
        </div>
      </div>
    </Dialog>
  )
}