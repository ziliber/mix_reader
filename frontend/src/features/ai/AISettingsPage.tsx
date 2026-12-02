import * as React from 'react'
import { KeyRound, Loader2, Pencil, RefreshCw } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  useAIConfigs,
  useCreateAIConfig,
  usePrompts,
  useUpdateAIConfig,
  useUpdatePrompt,
} from '@/features/ai/queries'
import { aiApi, type AIConfigItem, type PromptTemplateItem } from '@/lib/api'

function ConfigForm({
  initial,
  lockedPurpose,
  onDone,
}: {
  initial?: AIConfigItem | null
  lockedPurpose?: 'chat' | 'embedding'
  onDone: () => void
}) {
  const create = useCreateAIConfig()
  const update = useUpdateAIConfig()
  const [f, setF] = React.useState({
    base_url: initial?.base_url ?? '',
    api_key: '',
    model: initial?.model ?? '',
    purpose: ((lockedPurpose ?? initial?.purpose) ?? 'chat') as 'chat' | 'embedding',
    temperature: initial?.params?.temperature != null ? String(initial.params.temperature) : '0.5',
  })
  const [modelList, setModelList] = React.useState<string[] | null>(null)
  const [fetching, setFetching] = React.useState(false)
  const [fetchErr, setFetchErr] = React.useState('')
  const saving = create.isPending || update.isPending

  const submit = () => {
    const params: Record<string, unknown> = { temperature: Number(f.temperature) }
    const data = { base_url: f.base_url, model: f.model, purpose: f.purpose, params, ...(f.api_key ? { api_key: f.api_key } : {}) }
    if (initial) {
      void update.mutate({ id: initial.id, data }, { onSettled: onDone })
    } else {
      void create.mutate(data, { onSettled: onDone })
    }
  }

  const fetchModels = async () => {
    if (!f.base_url.trim()) return
    setFetching(true)
    setFetchErr('')
    setModelList(null)
    try {
      const res = await aiApi.models({ base_url: f.base_url, api_key: f.api_key || undefined })
      setModelList(res.models ?? [])
    } catch (e) {
      setFetchErr(e instanceof Error ? e.message : '获取模型列表失败')
    } finally {
      setFetching(false)
    }
  }

  return (
    <div className="space-y-3">
      <label className="block text-sm">
        Base URL（OpenAI 兼容）
        <Input value={f.base_url} onChange={(e) => { setF({ ...f, base_url: e.target.value }); setModelList(null) }} placeholder="https://api.openai.com/v1" />
      </label>
      <label className="block text-sm">
        API Key{initial?.has_api_key ? '（已保存，留空则不变）' : ''}
        <div className="relative">
          <Input value={f.api_key} onChange={(e) => setF({ ...f, api_key: e.target.value })} placeholder={initial?.has_api_key ? '••••••••（已配置）' : 'sk-...'} type="password" />
          {initial?.has_api_key && <KeyRound className="absolute right-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />}
        </div>
      </label>

      <label className="block text-sm">
        模型
        <Input value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} placeholder={f.purpose === 'embedding' ? 'text-embedding-3-small' : 'gpt-4o-mini'} />
      </label>

      {lockedPurpose ? (
        <div className="text-xs text-muted-foreground">
          用途：{lockedPurpose === 'chat' ? '对话（chat）' : '向量嵌入（embedding）'}
        </div>
      ) : (
        <label className="block text-sm">
          用途
          <select
            value={f.purpose}
            onChange={(e) => setF({ ...f, purpose: e.target.value as 'chat' | 'embedding' })}
            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
          >
            <option value="chat">对话（chat）</option>
            <option value="embedding">向量嵌入（embedding）</option>
          </select>
        </label>
      )}

      {f.purpose === 'chat' && (
        <label className="block text-sm">
          Temperature
          <Input type="number" step="0.1" min={0} max={2} value={f.temperature} onChange={(e) => setF({ ...f, temperature: e.target.value })} />
        </label>
      )}

      <div>
        <Button type="button" variant="outline" size="sm" onClick={fetchModels} disabled={fetching || !f.base_url.trim()}>
          {fetching ? <><Loader2 className="size-3.5 animate-spin" /> 获取中…</> : <><RefreshCw className="size-3.5" /> 获取模型列表</>}
        </Button>
        {fetchErr && <p className="mt-1 text-xs text-destructive">{fetchErr}</p>}
        {modelList && (
          <div className="mt-2 max-h-40 overflow-y-auto rounded-md border">
            {modelList.length === 0 ? (
              <p className="p-2 text-xs text-muted-foreground">未返回任何模型</p>
            ) : (
              <ul>
                {modelList.map((m) => (
                  <li key={m}>
                    <button
                      type="button"
                      className="flex w-full px-2 py-1 text-left text-xs hover:bg-accent"
                      onClick={() => setF({ ...f, model: m })}
                    >
                      {m}{m === f.model ? ' ✓' : ''}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>取消</Button>
        <Button onClick={submit} disabled={saving || !f.base_url || !f.model}>
          保存
        </Button>
      </div>
    </div>
  )
}

function PromptEditor({ p, onClose }: { p: PromptTemplateItem; onClose: () => void }) {
  const update = useUpdatePrompt()
  const [content, setContent] = React.useState(p.content)
  const [desc, setDesc] = React.useState(p.description ?? '')

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">占位符：{'{title}'}{'　{text}'}{'　{context}'}{'　{question}'}（按提示词内容选用）</p>
      <label className="block text-sm">说明
        <Input value={desc} onChange={(e) => setDesc(e.target.value)} />
      </label>
      <label className="block text-sm">提示词内容
        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={7}
          className="w-full rounded-md border border-input bg-background p-2 font-mono text-xs"
        />
      </label>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>取消</Button>
        <Button
          onClick={() => {
            void update.mutate({ key: p.key, data: { content, description: desc } }, { onSettled: onClose })
          }}
          disabled={!content.trim()}
        >
          保存提示词
        </Button>
      </div>
    </div>
  )
}

/** 单个用途的模型配置（单例：只配置一个，无名称、无列表、无删除）。 */
function ModelConfigCard({
  title,
  subtitle,
  purpose,
  current,
  onEdit,
}: {
  title: string
  subtitle: string
  purpose: 'chat' | 'embedding'
  current?: AIConfigItem
  onEdit: () => void
}) {
  const purposeLabel = purpose === 'chat' ? '对话' : '向量'
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold">{title}</h2>
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </div>
        <Button size="sm" onClick={onEdit}>
          {current ? '修改模型' : `设置${purposeLabel}模型`}
        </Button>
      </div>
      <div className="mt-3">
        {current ? (
          <div className="space-y-1 rounded-md border px-3 py-2 text-sm">
            <p className="flex items-center gap-2">
              <span className="font-medium">{current.model}</span>
              {current.has_api_key && <KeyRound className="inline size-3 text-muted-foreground" />}
            </p>
            <p className="truncate text-xs text-muted-foreground">{current.base_url}</p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            尚未设置{purposeLabel}模型。点击右上角开始配置。
          </p>
        )}
      </div>
    </Card>
  )
}

export function AISettingsPage() {
  const { data: configs } = useAIConfigs()
  const { data: prompts } = usePrompts()
  const [editing, setEditing] = React.useState<AIConfigItem | 'new' | null>(null)
  const [editingPurpose, setEditingPurpose] = React.useState<'chat' | 'embedding'>('chat')
  const [editingPrompt, setEditingPrompt] = React.useState<PromptTemplateItem | null>(null)

  const chatModel = (configs ?? []).find((c) => c.purpose === 'chat')
  const embedModel = (configs ?? []).find((c) => c.purpose === 'embedding')

  const startEdit = (purpose: 'chat' | 'embedding') => {
    const existing = (configs ?? []).find((c) => c.purpose === purpose)
    setEditingPurpose(purpose)
    setEditing(existing ?? 'new')
  }

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6">
      <div className="mx-auto max-w-3xl space-y-5">
        <div>
          <h1 className="text-xl font-bold">AI / 索引配置</h1>
          <p className="mt-1 text-sm text-muted-foreground">对话模型与向量嵌入模型各配置一个；点「获取模型列表」可自动填充可用模型。</p>
        </div>

        <ModelConfigCard
          title="对话模型"
          subtitle="用于向模型提问、全文增强与生成"
          purpose="chat"
          current={chatModel}
          onEdit={() => startEdit('chat')}
        />

        <ModelConfigCard
          title="向量嵌入模型"
          subtitle="用于阅读库向量索引（RAG）"
          purpose="embedding"
          current={embedModel}
          onEdit={() => startEdit('embedding')}
        />

        {/* 提示词 */}
        <Card className="p-4">
          <h2 className="mb-3 text-base font-semibold">预设提示词（可修改）</h2>
          <div className="space-y-2">
            {(prompts ?? []).map((p) => (
              <div key={p.key} className="flex items-center gap-2 rounded-md border px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{p.key}</p>
                  <p className="truncate text-xs text-muted-foreground">{p.description}</p>
                </div>
                <button className="rounded p-1 text-muted-foreground hover:text-foreground" onClick={() => setEditingPrompt(p)} aria-label="编辑提示词">
                  <Pencil className="size-4" />
                </button>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Config Dialog */}
      {editing && (
        <Dialog open onClose={() => setEditing(null)} title={editing === 'new' ? `设置${editingPurpose === 'chat' ? '对话' : '向量'}模型` : `修改${editingPurpose === 'chat' ? '对话' : '向量'}模型`}>
          <ConfigForm
            initial={editing === 'new' ? null : editing}
            lockedPurpose={editingPurpose}
            onDone={() => setEditing(null)}
          />
        </Dialog>
      )}

      {/* Prompt Dialog */}
      {editingPrompt && (
        <Dialog open onClose={() => setEditingPrompt(null)} title={editingPrompt.key}>
          <PromptEditor p={editingPrompt} onClose={() => setEditingPrompt(null)} />
        </Dialog>
      )}
    </div>
  )
}