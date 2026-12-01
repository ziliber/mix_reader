import { Download, KeyRound, ShieldCheck } from 'lucide-react'

import { buttonVariants } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'

const READ_TOOLS = [
  ['search_novels', 'keyword / tag / library_id', '按关键字、标签、类型检索文件'],
  ['find_by_tag', 'tag', '按标签名检索文件'],
  ['get_file', 'file_id', '获取单个文件信息'],
  ['list_copies', 'root_file_id / kind', '列出副本'],
  ['search_vector', 'query / top_k', '向量检索片段（需先建索引）'],
  ['task_status', 'task_id', '查询后台任务状态'],
]

const WRITE_TOOLS = [
  ['create_excerpt_copy', 'file_id / text', '新建小说选段副本'],
  ['create_edit_copy', 'file_id / to', '新建格式编辑副本'],
  ['create_convert_copy', 'file_id / preset', '新建转码副本并触发后台转换'],
  ['describe_file', 'file_id / description', '写文件描述 / 剧情大纲'],
  ['tag_copy', 'target / tag_name', '为文件或副本打标签'],
]

const MCP_URL =
  typeof window !== 'undefined' ? `${window.location.origin}/api/mcp` : '/api/mcp'
const SKILL_URL =
  typeof window !== 'undefined' ? `${window.location.origin}/api/skill/zip` : '/api/skill/zip'

function ToolTable({ rows, tone }: { rows: string[][]; tone: 'read' | 'write' }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b text-left text-xs uppercase text-muted-foreground">
          <th className="py-1.5 pr-2 font-medium">工具</th>
          <th className="py-1.5 pr-2 font-medium">参数</th>
          <th className="py-1.5 font-medium">说明</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([name, params, desc]) => (
          <tr key={name} className="border-b border-border/50 last:border-0">
            <td className="py-1.5 pr-2 font-mono text-xs">
              <span
                className={
                  tone === 'read'
                    ? 'rounded bg-sky-500/10 px-1.5 py-0.5 text-sky-600'
                    : 'rounded bg-amber-500/10 px-1.5 py-0.5 text-amber-600'
                }
              >
                {name}
              </span>
            </td>
            <td className="py-1.5 pr-2 font-mono text-xs text-muted-foreground">{params}</td>
            <td className="py-1.5 text-muted-foreground">{desc}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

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

        {/* MCP 连接地址 + 下载 */}
        <Card className="p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 font-semibold">
                <KeyRound className="size-4" /> MCP 连接地址
              </h2>
              <code className="mt-2 inline-block rounded bg-secondary px-2 py-1 text-xs">
                {MCP_URL}
              </code>
            </div>
            <a
              href={SKILL_URL}
              download
              className={cn(buttonVariants({ size: 'sm' }), 'shrink-0')}
            >
              <Download className="size-4" /> 下载 Skill 包
            </a>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Skill 包包含 <code>mcp-config.json</code>（连接配置）、<code>SKILL.md</code>
            （工具清单与调用示例）和 <code>README.md</code>，连接地址已按当前域名生成。
          </p>
        </Card>

        {/* 连接方法 */}
        <Card className="p-4 text-sm">
          <h2 className="mb-2 font-semibold">连接方法</h2>
          <ol className="list-inside list-decimal space-y-1 text-muted-foreground">
            <li>下载上方 Skill 包并解压；</li>
            <li>在支持 MCP 的客户端导入 <code>mcp-config.json</code>，或直接填写 MCP 地址；</li>
            <li>客户端会通过 Streamable HTTP 连接，自动发现下方工具。</li>
          </ol>
        </Card>

        {/* 工具清单 */}
        <Card className="p-4 text-sm">
          <h2 className="mb-1 font-semibold">工具清单 — 只读</h2>
          <p className="mb-2 text-xs text-muted-foreground">检索阅读库内容，不产生任何写操作。</p>
          <ToolTable rows={READ_TOOLS} tone="read" />
        </Card>
        <Card className="p-4 text-sm">
          <h2 className="mb-1 font-semibold">工具清单 — 仅新建副本 / 写元数据</h2>
          <p className="mb-2 text-xs text-muted-foreground">
            改动以副本保存，不写回原文件；每个写操作都会记录审计日志。
          </p>
          <ToolTable rows={WRITE_TOOLS} tone="write" />
        </Card>

        {/* 安全约束 */}
        <Card className="flex items-start gap-2 p-4 text-sm">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" />
          <div>
            <h2 className="font-semibold">安全约束</h2>
            <ul className="mt-1 list-inside list-disc space-y-1 text-muted-foreground">
              <li>严格只读检索 + 仅新建副本 / 只写元数据；</li>
              <li>
                明确<b>不提供</b>删除、移动、重命名、覆盖原文件、修改文件内容或执行任意命令；
              </li>
              <li>非白名单的主机连接会被拒绝（HTTP 421）。</li>
            </ul>
          </div>
        </Card>

        {/* 基本用法 */}
        <Card className="p-4 text-sm text-muted-foreground">
          <h2 className="mb-2 font-semibold text-foreground">基本用法</h2>
          <ul className="list-inside list-disc space-y-1">
            <li>首页新建阅读库 → 点击「同步」扫描目录文件</li>
            <li>文件列表支持按类型筛选、搜索、虚拟滚动，右键呼出常用命令</li>
            <li>阅读地址栏参数保存了筛选、滚动位置、繁简与倍速，刷新可恢复</li>
            <li>视频默认静音，可在播放条开启声音或调整倍速</li>
            <li>阅读库内可配置索引，向小说提问或让 AI 打标签 / 写描述 / 生成大纲</li>
            <li>文件支持格式转换（视频 H.264/H.265、图片 JPEG/PNG、小说 txt/md）</li>
          </ul>
        </Card>
      </div>
    </div>
  )
}