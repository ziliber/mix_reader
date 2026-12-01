import * as React from 'react'
import { Plus, Pencil, Trash2, KeyRound } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  useAIConfigs,
  useCreateAIConfig,
  usePrompts,
  useRemoveAIConfig,
  useUpdateAIConfig,
  useUpdatePrompt,
} from '@/features/ai/queries'
import type { AIConfigItem, PromptTemplateItem } from '@/lib/api'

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
    name: initial?.name ?? '',
    base_url: initial?.base_url ?? '',
    api_key: '',
    model: initial?.model ?? '',
    purpose: ((lockedPurpose ?? initial?.purpose) ?? 'chat') as 'chat' | 'embedding',
    temperature: initial?.params?.temperature != null ? String(initial.params.temperature) : '0.5',
  })
  const saving = create.isPending || update.isPending

  const submit = () => {
    const params: Record<string, unknown> = { temperature: Number(f.temperature) }
    if (initial) {
      void update.mutate(
        { id: initial.id, data: { name: f.name, base_url: f.base_url, model: f.model, purpose: f.purpose, params, ...(f.api_key ? { api_key: f.api_key } : {}) } },
        { onSettled: onDone },
      )
    } else {
      void create.mutate(
        { name: f.name, base_url: f.base_url, model: f.model, purpose: f.purpose, params, ...(f.api_key ? { api_key: f.api_key } : {}) },
        { onSettled: onDone },
      )
    }
  }

  return (
    <div className="space-y-3">
      <label className="block text-sm">
        配置名称
        <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="如：本地OpenAI" />
      </label>
      <label className="block text-sm">
        Base URL（OpenAI 兼容）
        <Input value={f.base_url} onChange={(e) => setF({ ...f, base_url: e.target.value })} placeholder="https://api.openai.com/v1" />
      </label>
      <label className="block text-sm">
        API Key{initial?.has_api_key ? '（已保存，留空则不变）' : ''}
        <div className="relative">
          <Input value={f.api_key} onChange={(e) => setF({ ...f, api_key: e.target.value })} placeholder={initial?.has_api_key ? '••••••••（已配置）' : 'sk-...'} type="password" />
          {initial?.has_api_key && <KeyRound className="absolute right-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />}
        </div>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm">
          模型
          <Input value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} placeholder={f.purpose === 'embedding' ? 'text-embedding-3-small' : 'gpt-4o-mini'} />
        </label>
        {lockedPurpose ? (
          <label className="block text-sm">
            用途
            <div className="flex h-9 items-center rounded-md border border-input bg-muted/40 px-2 text-sm text-muted-foreground">
              {lockedPurpose === 'chat' ? '对话（chat）' : '向量嵌入（embedding）'}
            </div>
          </label>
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
      </div>
      {f.purpose === 'chat' && (
        <label className="block text-sm">
          Temperature
          <Input type="number" step="0.1" min={0} max={2} value={f.temperature} onChange={(e) => setF({ ...f, temperature: e.target.value })} />
        </label>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>取消</Button>
        <Button onClick={submit} disabled={saving || !f.name || !f.base_url || !f.model}>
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

/** 单个用途的模型列表（对话 或 向量嵌入）。 */
function ModelListCard({
  title,
  subtitle,
  purpose,
  items,
  emptyText,
  onAdd,
  onEdit,
  onDelete,
}: {
  title: string
  subtitle: string
  purpose: 'chat' | 'embedding'
  items: AIConfigItem[]
  emptyText: string
  onAdd: () => void
  onEdit: (c: AIConfigItem) => void
  onDelete: (c: AIConfigItem) => void
}) {
  return (
    <Card className="p-4">
      <div className="mb-1 flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold">{title}</h2>
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </div>
        <Button size="sm" onClick={onAdd}>
          <Plus className="size-3" /> 新增{purpose === 'chat' ? '对话' : '向量'}模型
        </Button>
      </div>
      <div className="mt-3">
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{emptyText}</p>
        ) : (
          <div className="space-y-2">
            {items.map((c) => (
              <div key={c.id} className="flex items-center gap-2 rounded-md border px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {c.name}
                    {c.has_api_key && <KeyRound className="ml-1 inline size-3 text-muted-foreground" />}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">{c.model} · {c.base_url}</p>
                </div>
                <button className="rounded p-1 text-muted-foreground hover:text-foreground" onClick={() => onEdit(c)} aria-label="编辑">
                  <Pencil className="size-4" />
                </button>
                <button className="rounded p-1 text-muted-foreground hover:text-danger" onClick={() => onDelete(c)} aria-label="删除">
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  )
}

export function AISettingsPage() {
  const { data: configs } = useAIConfigs()
  const { data: prompts } = usePrompts()
  const remove = useRemoveAIConfig()
  const [editing, setEditing] = React.useState<AIConfigItem | 'new' | null>(null)
  const [editingPurpose, setEditingPurpose] = React.useState<'chat' | 'embedding'>('chat')
  const [editingPrompt, setEditingPrompt] = React.useState<PromptTemplateItem | null>(null)

  const chatModels = (configs ?? []).filter((c) => c.purpose === 'chat')
  const embedModels = (configs ?? []).filter((c) => c.purpose === 'embedding')

  const startAdd = (purpose: 'chat' | 'embedding') => {
    setEditingPurpose(purpose)
    setEditing('new')
  }

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6">
      <div className="mx-auto max-w-3xl space-y-5">
        <div>
          <h1 className="text-xl font-bold">AI / 索引配置</h1>
          <p className="mt-1 text-sm text-muted-foreground">对话模型与向量嵌入模型分开配置；索引使用向量模型生成嵌入。</p>
        </div>

        <div className="space-y-5">
          {/* 对话模型 */}
          <ModelListCard
            title="对话模型"
            subtitle="用于向模型提问、全文增强与生成"
            purpose="chat"
            items={chatModels}
            emptyText="尚未配置对话模型。新增后将用于提问与增强。" 
            onAdd={() => startAdd('chat')}
            onEdit={(c) => { setEditingPurpose('chat'); setEditing(c) }}
            onDelete={(c) => window.confirm(`删除对话模型「${c.name}」？`) && remove.mutate(c.id)}
          />

          {/* 向量嵌入模型 */}
          <ModelListCard
            title="向量嵌入模型"
            subtitle="用于阅读库向量索引（RAG）"
            purpose="embedding"
            items={embedModels}
            emptyText="尚未配置向量嵌入模型。索引构建前需要先配置。" 
            onAdd={() => startAdd('embedding')}
            onEdit={(c) => { setEditingPurpose('embedding'); setEditing(c) }}
            onDelete={(c) => window.confirm(`删除向量模型「${c.name}」？`) && remove.mutate(c.id)}
          />
        </div>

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
        <Dialog open onClose={() => setEditing(null)} title={editing === 'new' ? `新增${editingPurpose === 'chat' ? '对话' : '向量'}模型` : `编辑 ${editing.name}`}>
          <ConfigForm
            initial={editing === 'new' ? null : editing}
            lockedPurpose={editing === 'new' ? editingPurpose : undefined}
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