import * as React from 'react'
import { Database, Play } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  useAIConfigs,
  useBuildIndex,
  useCreateIndexConfig,
  useIndexConfig,
  useUpdateIndexConfig,
} from '@/features/ai/queries'
import type { IndexConfigItem } from '@/lib/api'

/** 阅读库内的索引配置区：配置切分参数 + 点击构建索引（任务后台运行）。 */
export function IndexConfigSection({ libraryId }: { libraryId: string }) {
  const { data: embConfigs } = useAIConfigs()
  const { data: idx } = useIndexConfig(libraryId)
  const build = useBuildIndex()
  const [open, setOpen] = React.useState(false)

  const embList = (embConfigs ?? []).filter((c) => c.purpose === 'embedding')

  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      {idx ? (
        <button className="rounded px-2 py-1 hover:bg-accent" onClick={() => setOpen(true)}>
          索引：{idx.chunk_size}字/块
        </button>
      ) : (
        <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
          <Database className="size-3" /> 配置索引
        </Button>
      )}
      {idx && (
        <Button variant="outline" size="sm" onClick={() => build.mutate(libraryId)} disabled={build.isPending}>
          <Play className="size-3" /> {build.isPending ? '构建中…' : '构建索引'}
        </Button>
      )}

      <Dialog open={open} onClose={() => setOpen(false)} title="索引配置">
        {embList.length === 0 ? (
          <div>
            <p className="text-sm text-amber-600">请先在「AI/索引配置」页新增一个 embedding 用途的模型配置。</p>
            <div className="mt-4 flex justify-end">
              <Button variant="ghost" onClick={() => setOpen(false)}>关闭</Button>
            </div>
          </div>
        ) : (
          <IndexConfigForm key={idx?.id ?? 'new'} libraryId={libraryId} idx={idx ?? null} embList={embList} onDone={() => setOpen(false)} />
        )}
      </Dialog>
    </div>
  )
}

function IndexConfigForm({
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
      <p className="text-xs text-muted-foreground">建立索引用后台任务执行，可在「任务中心」查看进度与暂停/重试。</p>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>取消</Button>
        <Button onClick={save} disabled={!emb}>保存</Button>
      </div>
    </div>
  )
}