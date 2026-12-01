import { Card } from '@/components/ui/card'

export function HelpPage() {
  return (
    <div className="h-full overflow-y-auto p-4 md:p-6">
      <div className="mx-auto max-w-3xl space-y-4">
        <div>
          <h1 className="text-2xl font-bold">帮助 / 模型助手</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            模型助手通过 MCP + Skill 接入本项目，仅可检索与创建副本，禁止删除或修改原文件。
          </p>
        </div>
        <Card className="p-4 text-sm">
          <h2 className="mb-2 font-semibold">MCP 连接地址</h2>
          <code className="rounded bg-secondary px-2 py-1 text-xs">
            {typeof window !== 'undefined' ? window.location.origin : ''}/api/mcp
          </code>
          <p className="mt-2 text-muted-foreground">
            Skill 下载包与完整工具说明将在 M8 里程碑提供。
          </p>
        </Card>
        <Card className="p-4 text-sm text-muted-foreground">
          <h2 className="mb-2 font-semibold text-foreground">基本用法</h2>
          <ul className="list-inside list-disc space-y-1">
            <li>首页新建阅读库 → 点击「同步」扫描目录文件</li>
            <li>文件列表支持按类型筛选、搜索、虚拟滚动，右键呼出常用命令</li>
            <li>阅读地址栏参数保存了筛选、滚动位置、繁简与倍速，刷新可恢复</li>
            <li>视频默认静音，可在播放条开启声音或调整倍速</li>
          </ul>
        </Card>
      </div>
    </div>
  )
}
