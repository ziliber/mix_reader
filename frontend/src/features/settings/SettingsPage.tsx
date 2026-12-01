import { Card } from '@/components/ui/card'
import { useConfig, useUpdateConfig } from '@/features/organization/queries'

export function SettingsPage() {
  const { data: config } = useConfig()
  const update = useUpdateConfig()

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6">
      <div className="mx-auto max-w-3xl space-y-4">
        <div>
          <h1 className="text-2xl font-bold">设置</h1>
          <p className="mt-1 text-sm text-muted-foreground">配置将持久化到服务端数据库。</p>
        </div>

        <Card className="space-y-4 p-4">
          <h2 className="text-base font-semibold">阅读与历史</h2>
          <label className="flex items-center justify-between gap-4 text-sm">
            <span className="min-w-32">历史记录保留条数</span>
            <input
              type="number"
              min={1}
              max={1000}
              value={config?.history_limit ?? 20}
              onChange={(e) =>
                void update.mutate({ history_limit: Number(e.target.value) || 20 })
              }
              className="h-8 w-24 rounded-md border border-input bg-background px-2 text-sm"
            />
          </label>
          <label className="flex items-center justify-between gap-4 text-sm">
            <span className="min-w-32">默认开启繁转简</span>
            <button
              role="switch"
              aria-checked={config?.auto_simplify ?? false}
              onClick={() => void update.mutate({ auto_simplify: !config?.auto_simplify })}
              className={`relative h-5 w-9 rounded-full transition-colors ${config?.auto_simplify ? 'bg-primary' : 'bg-secondary'}`}
            >
              <span
                className={`absolute top-0.5 size-4 rounded-full bg-background shadow transition-transform ${config?.auto_simplify ? 'translate-x-4' : 'translate-x-0.5'}`}
              />
            </button>
          </label>
          <label className="flex items-center justify-between gap-4 text-sm">
            <span className="min-w-32">默认排序</span>
            <select
              value={config?.default_sort ?? 'name'}
              onChange={(e) => void update.mutate({ default_sort: e.target.value })}
              className="h-8 rounded-md border border-input bg-background px-2 text-sm"
            >
              <option value="name">名称</option>
              <option value="size">大小</option>
              <option value="mtime">修改时间</option>
              <option value="created_at">入库时间</option>
              <option value="updated_at">更新时间</option>
            </select>
          </label>
        </Card>

        <Card className="p-4 text-sm text-muted-foreground">
          <h2 className="mb-2 text-base font-semibold text-foreground">后续里程碑</h2>
          <ul className="list-inside list-disc space-y-1">
            <li>向量模型 / OpenAI 接口配置（M6）</li>
            <li>格式转换预设（M7）</li>
            <li>代理设置（M6 / M7）</li>
          </ul>
        </Card>
      </div>
    </div>
  )
}