import * as React from 'react'
import { Columns, RotateCcw } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { SplitWorkspace, SPLIT_KEY } from '@/features/split/SplitWorkspace'

export function SplitPage() {
  const [key, setKey] = React.useState(0)

  const reset = () => {
    localStorage.removeItem(SPLIT_KEY)
    setKey((k) => k + 1)
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b px-3 py-2">
        <Columns className="size-4" />
        <span className="font-semibold">分屏</span>
        <span className="hidden text-xs text-muted-foreground sm:inline">
          任意分屏：拖拽标题移动 · 拖分割条调大小 · 右键插入/关闭 · 布局自动保存
        </span>
        <div className="ml-auto">
          <Button variant="outline" size="sm" onClick={reset}>
            <RotateCcw className="size-3.5" /> 重置布局
          </Button>
        </div>
      </div>
      <div className="min-h-0 flex-1">
        <SplitWorkspace key={key} />
      </div>
    </div>
  )
}