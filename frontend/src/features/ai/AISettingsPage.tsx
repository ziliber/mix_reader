import * as React from 'react'
import { Plus, Pencil, Trash2, KeyRound } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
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

function ConfigForm({ initial, onDone }: { initial?: AIConfigItem | null; onDone: () => void }) {
  const create = useCreateAIConfig()
  const update = useUpdateAIConfig()
  const [f, setF] = React.useState({
    name: initial?.name ?? '',
    base_url: initial?.base_url ?? '',
    api_key: '',
    model: initial?.model ?? '',
    purpose: (initial?.purpose ?? 'chat') as 'chat' | 'embedding',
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
          <Input value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} placeholder="gpt-4o-mini" />
        </label>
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

export function AISettingsPage() {
  const { data: configs } = useAIConfigs()
  const { data: prompts } = usePrompts()
  const remove = useRemoveAIConfig()
  const [editing, setEditing] = React.useState<AIConfigItem | 'new' | null>(null)
  const [editingPrompt, setEditingPrompt] = React.useState<PromptTemplateItem | null>(null)

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6">
      <div className="mx-auto max-w-3xl space-y-5">
        <div>
          <h1 className="text-xl font-bold">AI / 索引配置</h1>
          <p className="mt-1 text-sm text-muted-foreground">配置 OpenAI 兼容模型（对话 + 向量嵌入），管理预设提示词。</p>
        </div>

        {/* 模型配置 */}
        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold">模型配置</h2>
            <Button size="sm" onClick={() => setEditing('new')}>
              <Plus className="size-3" /> 新增
            </Button>
          </div>
          {(configs ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">尚未配置模型。新增一个对话模型用于提问/增强，一个嵌入模型用于索引。</p>
          ) : (
            <div className="space-y-2">
              {(configs ?? []).map((c) => (
                <div key={c.id} className="flex items-center gap-2 rounded-md border px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {c.name}
                      <Badge variant={c.purpose === 'chat' ? 'default' : 'secondary'} className="ml-2">
                        {c.purpose === 'chat' ? '对话' : '嵌入'}
                      </Badge>
                      {c.has_api_key && <KeyRound className="ml-1 inline size-3 text-muted-foreground" />}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">{c.model} · {c.base_url}</p>
                  </div>
                  <button className="rounded p-1 text-muted-foreground hover:text-foreground" onClick={() => setEditing(c)} aria-label="编辑">
                    <Pencil className="size-4" />
                  </button>
                  <button className="rounded p-1 text-muted-foreground hover:text-danger" onClick={() => window.confirm(`删除配置「${c.name}」？`) && remove.mutate(c.id)} aria-label="删除">
                    <Trash2 className="size-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </Card>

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
        <Dialog open onClose={() => setEditing(null)} title={editing === 'new' ? '新增模型配置' : `编辑 ${editing.name}`}>
          <ConfigForm initial={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />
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