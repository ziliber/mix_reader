import * as React from 'react'
import { Send, Sparkles, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { useAsk, useAIConfigs } from '@/features/ai/queries'

const PRESET_QUESTIONS = ['这本书讲了什么？', '主要人物有哪些？', '结局是什么？']

/** 文本内提问面板：可带入全文或当前选中的文字。 */
export function AskPanel({
  fileId,
  selectedText,
  onClose,
}: {
  fileId: string
  selectedText?: string
  onClose: () => void
}) {
  const ask = useAsk()
  const { data: chatConfigs } = useAIConfigs()
  const [question, setQuestion] = React.useState('')
  const [answer, setAnswer] = React.useState('')
  const [loading, setLoading] = React.useState(false)
  const [chatCfg, setChatCfg] = React.useState('')
  const chatList = (chatConfigs ?? []).filter((c) => c.purpose === 'chat')
  const hasSelection = !!selectedText && selectedText.length > 0

  React.useEffect(() => {
    if (!chatCfg && chatList.length) setChatCfg(chatList[0].id)
  }, [chatList, chatCfg])

  const submit = (q?: string) => {
    const text = q ?? question
    if (!text.trim() || loading) return
    setLoading(true)
    setAnswer('')
    ask.mutate(
      { fileId, question: text.trim(), selection: hasSelection ? selectedText : undefined, chat_config_id: chatCfg || undefined },
      {
        onSuccess: (r) => { setAnswer(r.answer); setLoading(false) },
        onError: () => { setAnswer('（请求失败，请检查模型配置）'); setLoading(false) },
      },
    )
  }

  return (
    <div className="flex flex-col border-t bg-card">
      <div className="flex items-center gap-2 border-b px-3 py-1.5">
        <Sparkles className="size-3.5 text-primary" />
        <span className="text-sm font-medium">向模型提问</span>
        {hasSelection && (
          <span className="ml-auto text-xs text-emerald-600">已带入选中文字</span>
        )}
        <button className="ml-auto rounded p-1 text-muted-foreground hover:bg-accent" onClick={onClose} aria-label="关闭">
          <X className="size-4" />
        </button>
      </div>

      <div className="flex gap-1 overflow-x-auto px-3 py-1.5">
        {PRESET_QUESTIONS.map((p) => (
          <button
            key={p}
            className="shrink-0 rounded-full border border-input px-2.5 py-0.5 text-xs text-muted-foreground hover:bg-accent"
            onClick={() => submit(p)}
            disabled={loading}
          >
            {p}
          </button>
        ))}
      </div>

      {chatList.length > 1 && (
        <div className="px-3 pb-1.5">
          <select
            value={chatCfg}
            onChange={(e) => setChatCfg(e.target.value)}
            className="h-7 w-full rounded-md border border-input bg-background px-2 text-xs"
            aria-label="对话模型"
          >
            {chatList.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
      )}

      <div className="flex gap-2 p-3">
        <textarea
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="向文本提问…"
          rows={2}
          className="flex-1 resize-none rounded-md border border-input bg-background p-2 text-sm"
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit() }}
        />
        <Button onClick={() => submit()} disabled={loading || !question.trim()}>
          <Send className="size-4" />
        </Button>
      </div>

      {answer && (
        <div className="max-h-56 overflow-y-auto border-t px-3 py-2 text-sm leading-relaxed">
          {answer}
        </div>
      )}
      {loading && <div className="px-3 pb-2 text-xs text-muted-foreground">思考中…</div>}
    </div>
  )
}