import { Card } from '@/components/ui/card'

export function SettingsPage() {
  return (
    <div className="h-full overflow-y-auto p-4 md:p-6">
      <div className="mx-auto max-w-3xl space-y-4">
        <div>
          <h1 className="text-2xl font-bold">设置</h1>
          <p className="mt-1 text-sm text-muted-foreground">全局设置项将在后续里程碑逐步开放。</p>
        </div>
        <Card className="p-4 text-sm text-muted-foreground">
          <ul className="list-inside list-disc space-y-1">
            <li>历史记录保留条数（默认 20）</li>
            <li>向量模型 / OpenAI 接口配置（M6）</li>
            <li>格式转换预设（M7）</li>
            <li>默认繁简转换、代理设置（M6 / M7）</li>
          </ul>
        </Card>
      </div>
    </div>
  )
}
