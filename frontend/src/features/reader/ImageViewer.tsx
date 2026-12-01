import * as React from 'react'
import Cropper, { type Area } from 'react-easy-crop'
import { Copy, RotateCcw, RotateCw, ZoomIn, ZoomOut } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { type OnCreateCopy, param } from '@/features/copies/types'
import { contentUrl } from '@/lib/api'

/** crop 使用 react-easy-crop 原生单位：0–100 百分比，可由 initialCroppedAreaPercentages 原样恢复。 */
type CropArea = { x: number; y: number; width: number; height: number }

/** 图片 / 动图：react-easy-crop 裁剪 / 旋转 / 缩放，改动只产出副本参数，不动原文件。
 *  传入 copyParams 时按副本参数只读渲染（CSS 呈现裁剪框，不落盘）。 */
export function ImageViewer({
  fileId,
  name,
  onCreateCopy,
  copyParams,
}: {
  fileId: string
  name: string
  onCreateCopy?: OnCreateCopy
  copyParams?: Record<string, unknown>
}) {
  const readonly = !!copyParams
  const inherited = copyParams
    ? param<CropArea | undefined>(copyParams, 'crop', undefined)
    : undefined
  const [crop, setCrop] = React.useState({ x: 0, y: 0 })
  const [zoom, setZoom] = React.useState(1)
  const [rotation, setRotation] = React.useState(0)
  const [flipH, setFlipH] = React.useState(false)
  const [cropPercent, setCropPercent] = React.useState<CropArea | null>(null)
  const [cropPixels, setCropPixels] = React.useState<CropArea | null>(null)

  React.useEffect(() => {
    if (!copyParams) return
    setRotation(param<number>(copyParams, 'rotation', 0))
    setZoom(param<number>(copyParams, 'zoom', 1))
    setFlipH(param<boolean>(copyParams, 'flip_h', false))
    if (inherited) setCropPercent(inherited)
  }, [copyParams, inherited])

  const save = () => {
    if (!onCreateCopy) return
    onCreateCopy({
      kind: 'image_edit',
      defaultTitle: `图片编辑 · ${name}`,
      params: {
        crop: cropPercent ?? inherited ?? { x: 0, y: 0, width: 100, height: 100 },
        rotation,
        zoom,
        flip_h: flipH,
        cropped_pixels: cropPixels,
      },
    })
  }

  const area = cropPercent ?? inherited
  // 只读渲染：按百分比裁剪框，用缩放 + 位移把裁剪区域放大到容器。
  const readonlyStyle: React.CSSProperties = readonly && area
    ? {
        transform: `scale(${100 / area.width}) translate(${-area.x}%, ${-area.y}%) rotate(${rotation}deg) scaleX(${flipH ? -1 : 1})`,
        transformOrigin: 'top left',
      }
    : readonly
      ? { transform: `rotate(${rotation}deg) scale(${zoom}) scaleX(${flipH ? -1 : 1})` }
      : {}

  return (
    <div className="relative flex h-full flex-col bg-neutral-950 dark:bg-black">
      {!readonly && onCreateCopy && (
        <div className="absolute left-1/2 top-2 z-10 flex flex-wrap items-center justify-center gap-1 rounded-md border bg-background/90 p-1 shadow backdrop-blur">
          <Button variant="ghost" size="icon" onClick={() => setZoom((z) => Math.max(1, +(z - 0.2).toFixed(2)))} aria-label="缩小"><ZoomOut className="size-4" /></Button>
          <span className="w-12 text-center text-xs tabular-nums">{Math.round(zoom * 100)}%</span>
          <Button variant="ghost" size="icon" onClick={() => setZoom((z) => Math.min(4, +(z + 0.2).toFixed(2)))} aria-label="放大"><ZoomIn className="size-4" /></Button>
          <Button variant="ghost" size="icon" onClick={() => setRotation((r) => (r + 90) % 360)} aria-label="旋转"><RotateCw className="size-4" /></Button>
          <Button variant="ghost" size="icon" onClick={() => setFlipH((v) => !v)} aria-label="水平翻转">⇋</Button>
          <Button variant="ghost" size="icon" onClick={() => { setCrop({ x: 0, y: 0 }); setZoom(1); setRotation(0); setFlipH(false); setCropPercent(null) }} aria-label="复位"><RotateCcw className="size-4" /></Button>
          <Button size="sm" onClick={save}><Copy className="size-4" /> 保存为副本</Button>
        </div>
      )}

      <div className="relative min-h-0 flex-1">
        {readonly ? (
          <div className="h-full w-full overflow-hidden">
            <img
              src={contentUrl(fileId)}
              alt={name}
              draggable={false}
              className="h-full w-full select-none object-contain"
              style={readonlyStyle}
            />
          </div>
        ) : (
          <Cropper
            image={contentUrl(fileId)}
            crop={crop}
            zoom={zoom}
            rotation={rotation}
            transform={flipH ? 'scaleX(-1)' : undefined}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onRotationChange={setRotation}
            onCropComplete={(percent: Area, pixels: Area) => {
              setCropPercent(percent)
              setCropPixels(pixels)
            }}
            initialCroppedAreaPercentages={inherited as Area | undefined}
            showGrid
          />
        )}
      </div>
      {readonly && (
        <div className="shrink-0 border-t border-white/10 px-3 py-1.5 text-center text-xs text-neutral-400">
          图片编辑副本（只读渲染）· 裁剪 {Math.round(area?.width ?? 100)}% · 旋转 {rotation}°
        </div>
      )}
    </div>
  )
}
