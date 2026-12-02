import * as React from 'react'
import { useNavigate, useSearch as useRouterSearch } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Database, Loader2, Play, Search, Sparkles } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { LibraryPicker } from '@/features/ai/LibraryPicker'
import {
  useAIConfigs,
  useBuildIndex,
  useCreateIndexConfig,
  useIndexConfig,
  useUpdateIndexConfig,
} from '@/features/ai/queries'
import { aiApi, type IndexConfigItem } from '@/lib/api'
import { defaultReaderSearch } from '@/lib/search'

/** 「RAG」页：对文件内容抽向量建索引，并按内容语义搜索。 */
export function RagPage() {
  const search = useRouterSearch({ from: '/rag' })
  const navigate = useNavigate()
  const q = typeof search?.q === 'string' ? search.q : ''
  const libFromUrl = typeof search?.library_id === 'string' ? search.library_id : ''
  const [libId, setLibId] = React.useState(libFromUrl)
  const [input, setInput] = React.useState(q)

  const { data: embConfigs } = useAIConfigs()
  const { data: idx } = useIndexConfig(libId)
  const build = useBuildIndex()
  const [cfgOpen, setCfgOpen] = React.useState(false)

  const embList = (embConfigs ?? []).filter((c) => c.purpose === 'embedding')

  // 内容语义搜索：绑定选库 + 关键词，自动执行。
  const contentSearch = useQuery({
    queryKey: ['rag', 'search', libId, q],
    queryFn: () => aiApi.search(libId, q, 8),
    enabled: !!libId && !!q,
  })

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const keyword = input.trim()
    if (!keyword || !libId) return
    void navigate({ to: '/rag', search: { q: keyword, library_id: libId } })
  }

  // 内容搜索在依赖变化的签名下重新执行
  const hits = contentSearch.data?.hits ?? []

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6">
      <div className="mx-auto max-w-4xl space-y-4">
        <div>
          <h1 className="text-xl font-bold">RAG · 文件内容向量索引</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            把文件内容切块并抽取向量，建立内容语义索引；之后按内容搜索。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-md border p-3">
          <LibraryPicker value={libId} onChange={setLibId} />
          <Button variant="outline" size="sm" onClick={() => setCfgOpen(true)} disabled={!libId}>
            <Database className="size-4" /> {idx ? `索引配置（${idx.chunk_size}字/块）` : '配置内容索引'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => libId && build.mutate(libId)}
            disabled={!libId || !idx || build.isPending}
            title="切块 + 抽向量，后台执行"
          >
            <Play className="size-4" /> {build.isPending ? '构建中…' : '构建内容索引'}
          </Button>
        </div>

        <form onSubmit={submit} className="flex items-center gap-2">
          <div className="relative min-w-40 flex-1">
            <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="按内容语义搜索…（需要先配置并构建内容索引）"
              className="pl-8 pr-20"
            />
            {contentSearch.isFetching && <Loader2 className="absolute right-2.5 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
          </div>
          <Button type="submit" disabled={!input.trim() || !libId}>
            <Sparkles className="size-4" /> 搜索
          </Button>
        </form>

        {contentSearch.isError && (
          <p className="text-sm text-red-600">搜索失败：请确认已配置 embedding 模型、构建了索引。</p>
        )}

        {hits.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">内容命中</p>
            {hits.map((h, i) => (
              <div
                key={`${h.file_id}-${h.chunk_index}-${i}`}
                className="rounded-md border p-3"
              >
                <p className="mb-1 truncate text-sm font-medium">{h.title}</p>
                <p className="line-clamp-4 text-xs leading-relaxed text-muted-foreground">{h.text}</p>
                {h.file_id && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="mt-1"
                    onClick={() =>
                      void navigate({
                        to: '/reader/$fileId',
                        params: { fileId: h.file_id! },
                        search: defaultReaderSearch,
                      })
                    }
                  >
                    打开文件
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* 索引配置对话框（复用现有索引配置表单） */}
        <Dialog open={cfgOpen} onClose={() => setCfgOpen(false)} title="内容索引配置">
          {embList.length === 0 ? (
            <div>
              <p className="text-sm text-amber-600">请先在「AI 配置」页新增一个 embedding 用途的模型配置。</p>
              <div className="mt-4 flex justify-end">
                <Button variant="ghost" onClick={() => setCfgOpen(false)}>关闭</Button>
              </div>
            </div>
          ) : (
            <RagConfigForm key={idx?.id ?? 'new'} libraryId={libId} idx={idx ?? null} embList={embList} onDone={() => setCfgOpen(false)} />
          )}
        </Dialog>
      </div>
    </div>
  )
}

function RagConfigForm({
  libraryId, idx, embList, onDone,
}: {
  libraryId: string
  idx: IndexConfigItem | null
  embList: { id: string; name: string; model: string }[]
  onDone: () => void
}) {
  const create = useCreateIndexConfig()
  const update = useUpdateIndexConfig()
  const [emb, setEmb] = React.useState(idx?.embedding_config_id ?? embList[0]?.id ?? '')
  const [chunkSize, setChunkSize] = React.useState(String(idx?.chunk_size ?? 1000))
  const [overlap, setOverlap] = React.useState(String(idx?.chunk_overlap ?? 150))
  const [concurrency, setConcurrency] = React.useState(String(idx?.concurrency ?? 4))

  const save = () => {
    const data = {
      embedding_config_id: emb,
      chunk_size: Number(chunkSize),
      chunk_overlap: Number(overlap),
      concurrency: Number(concurrency),
    }
    if (idx) void update.mutate({ id: idx.id, data }, { onSettled: onDone })
    else void create.mutate({ library_id: libraryId, ...data }, { onSettled: onDone })
  }

  return (
    <div className="space-y-3">
      <label className="block text-sm">
        嵌入模型
        <select value={emb} onChange={(e) => setEmb(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
          {embList.map((e) => <option key={e.id} value={e.id}>{e.name}（{e.model}）</option>)}
        </select>
      </label>
      <div className="grid grid-cols-3 gap-3">
        <label className="block text-sm">块大小
          <Input type="number" min={64} value={chunkSize} onChange={(e) => setChunkSize(e.target.value)} />
        </label>
        <label className="block text-sm">重叠
          <Input type="number" min={0} value={overlap} onChange={(e) => setOverlap(e.target.value)} />
        </label>
        <label className="block text-sm">并发
          <Input type="number" min={1} max={32} value={concurrency} onChange={(e) => setConcurrency(e.target.value)} />
        </label>
      </div>
      <p className="text-xs text-muted-foreground">建立索引用后台任务执行，可在「任务中心」查看进度。</p>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>取消</Button>
        <Button onClick={save} disabled={!emb}>保存</Button>
      </div>
    </div>
  )
}