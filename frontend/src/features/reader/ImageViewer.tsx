import * as React from 'react'
import { Maximize2, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { contentUrl } from '@/lib/api'

/** 图片 / 动图查看：缩放 + 拖拽。M2 只读查看，裁剪/旋转/副本在 M3 接入。 */
export function ImageViewer({ fileId, name }: { fileId: string; name: string }) {
  const [zoom, setZoom] = React.useState(1)
  const [offset, setOffset] = React.useState({ x: 0, y: 0 })
  const drag = React.useRef<{ x: number; y: number; ox: number; oy: number } | null>(null)

  const reset = () => {
    setZoom(1)
    setOffset({ x: 0, y: 0 })
  }

  return (
    <div className="relative flex h-full flex-col bg-neutral-950/95 dark:bg-black">
      <div className="absolute left-1/2 top-3 z-10 flex -translate-x-1/2 items-center gap-1 rounded-md border bg-background/90 p-1 shadow backdrop-blur">
        <Button variant="ghost" size="icon" onClick={() => setZoom((z) => Math.max(0.1, +(z - 0.2).toFixed(2)))} aria-label="缩小">
          <ZoomOut className="size-4" />
        </Button>
        <span className="w-14 text-center text-xs tabular-nums">{Math.round(zoom * 100)}%</span>
        <Button variant="ghost" size="icon" onClick={() => setZoom((z) => Math.min(8, +(z + 0.2).toFixed(2)))} aria-label="放大">
          <ZoomIn className="size-4" />
        </Button>
        <Button variant="ghost" size="icon" onClick={reset} aria-label="复位">
          <RotateCcw className="size-4" />
        </Button>
        <Button variant="ghost" size="icon" onClick={() => setZoom(1)} aria-label="适应窗口" title="适应窗口">
          <Maximize2 className="size-4" />
        </Button>
      </div>

      <div
        className="flex min-h-0 flex-1 items-center justify-center overflow-hidden"
        onWheel={(e) => {
          e.preventDefault()
          setZoom((z) => Math.min(8, Math.max(0.1, +(z - e.deltaY * 0.001).toFixed(2))))
        }}
        onMouseDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y }
        }}
        onMouseMove={(e) => {
          if (!drag.current) return
          setOffset({
            x: drag.current.ox + e.clientX - drag.current.x,
            y: drag.current.oy + e.clientY - drag.current.y,
          })
        }}
        onMouseUp={() => (drag.current = null)}
        onMouseLeave={() => (drag.current = null)}
        onDoubleClick={reset}
        style={{ cursor: drag.current ? 'grabbing' : 'grab' }}
      >
        <img
          src={contentUrl(fileId)}
          alt={name}
          draggable={false}
          className="max-h-full max-w-full select-none object-contain"
          style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})` }}
        />
      </div>
    </div>
  )
}
