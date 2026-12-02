import * as React from 'react'
import Cropper, { type Area } from 'react-easy-crop'

import { type OnCreateCopy, param } from '@/features/copies/types'
import { contentUrl } from '@/lib/api'

/** crop 使用 react-easy-crop 原生单位：0–100 百分比，可由 initialCroppedAreaPercentages 原样恢复。 */
export type CropArea = { x: number; y: number; width: number; height: number }

/** 图片编辑状态全部提升到父级（ReaderPage），标题栏工具条直接操作，ImageViewer 内不放任何悬浮层，避免遮挡图片。 */
export interface ImageEditState {
  editing: boolean
  setEditing: (v: boolean) => void
  crop: { x: number; y: number }
  setCrop: (c: { x: number; y: number }) => void
  zoom: number
  setZoom: (z: number | ((prev: number) => number)) => void
  rotation: number
  setRotation: (r: number | ((prev: number) => number)) => void
  flipH: boolean
  setFlipH: (v: boolean) => void
  cropPercent: CropArea | null
  setCropPercent: (a: CropArea | null) => void
  cropPixels: CropArea | null
  setCropPixels: (a: CropArea | null) => void
  zoomIn: () => void
  zoomOut: () => void
  rotate: () => void
  flip: () => void
  reset: () => void
  save: () => void
}

/**
 * 图片 / 动图渲染组件（受控）。
 * - 仅渲染内容：查看态渲染纯图（可缩放/旋转），编辑态渲染 Cropper（可缩放/裁剪）。
 * - 编辑工具（缩放/旋转/翻转/复位/保存副本）由父级渲染在阅读器标题栏右侧，此处不放悬浮层，避免遮挡图片。
 * - 缩放不设上限（任意放大）。
 * - 传入 copyParams 时按副本参数只读渲染（CSS 呈现裁剪框，不落盘）。
 */
export function ImageViewer({
  fileId,
  name,
  edit,
  copyParams,
}: {
  fileId: string
  name: string
  edit?: ImageEditState
  copyParams?: Record<string, unknown>
}) {
  const readonly = !!copyParams
  const inherited = copyParams
    ? param<CropArea | undefined>(copyParams, 'crop', undefined)
    : undefined
  // 若未提供受控状态（如只读动画/副本），从 copyParams 取只读展示参数。
  const cp = copyParams ?? {}
  const rotation = edit?.rotation ?? param<number>(cp, 'rotation', 0)
  const flipH = edit?.flipH ?? param<boolean>(cp, 'flip_h', false)
  const zoom = edit?.zoom ?? param<number>(cp, 'zoom', 1)
  const area = edit?.cropPercent ?? inherited
  const editing = edit?.editing ?? false

  // 只读副本：按裁剪框 CSS 放大呈现；查看态用统一 transform。
  const readonlyStyle: React.CSSProperties = readonly && area
    ? {
        transform: `scale(${100 / area.width}) translate(${-area.x}%, ${-area.y}%) rotate(${rotation}deg) scaleX(${flipH ? -1 : 1})`,
        transformOrigin: 'top left',
      }
    : readonly
      ? { transform: `rotate(${rotation}deg) scale(${zoom}) scaleX(${flipH ? -1 : 1})` }
      : {}

  // 非副本：查看/编辑统一用 object-contain 缩放（任意倍数）。
  const viewStyle: React.CSSProperties = readonly
    ? readonlyStyle
    : {
        transform: `rotate(${rotation}deg) scale(${zoom}) scaleX(${flipH ? -1 : 1})`,
      }

  return (
    <div className="flex h-full flex-col bg-neutral-950 dark:bg-black">
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {!readonly && editing && edit ? (
          <Cropper
            image={contentUrl(fileId)}
            crop={edit.crop}
            zoom={edit.zoom}
            rotation={edit.rotation}
            transform={edit.flipH ? 'scaleX(-1)' : undefined}
            onCropChange={edit.setCrop}
            onZoomChange={(z) => edit.setZoom(z)}
            onRotationChange={(r) => edit.setRotation(r)}
            onCropComplete={(percent: Area, pixels: Area) => {
              edit.setCropPercent(percent)
              edit.setCropPixels(pixels)
            }}
            initialCroppedAreaPercentages={inherited as Area | undefined}
            showGrid
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center overflow-hidden">
            <img
              src={contentUrl(fileId)}
              alt={name}
              draggable={false}
              className="max-h-[95%] max-w-[95%] select-none object-contain"
              style={viewStyle}
            />
          </div>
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

/** 图片编辑状态钩子：供 ReaderPage 持有并传给 ImageViewer，工具条按钮回调这些 setter。 */
export function useImageEdit(
  onCreateCopy?: OnCreateCopy,
  copyParams?: Record<string, unknown>,
): ImageEditState {
  const [editing, setEditing] = React.useState(false)
  const [crop, setCrop] = React.useState({ x: 0, y: 0 })
  const [zoom, setZoom] = React.useState(1)
  const [rotation, setRotation] = React.useState(0)
  const [flipH, setFlipH] = React.useState(false)
  const [cropPercent, setCropPercent] = React.useState<CropArea | null>(null)
  const [cropPixels, setCropPixels] = React.useState<CropArea | null>(null)

  const inherited = copyParams
    ? param<CropArea | undefined>(copyParams, 'crop', undefined)
    : undefined

  // 切换到副本参数时同步
  React.useEffect(() => {
    if (!copyParams) return
    setRotation(param<number>(copyParams, 'rotation', 0))
    setZoom(param<number>(copyParams, 'zoom', 1))
    setFlipH(param<boolean>(copyParams, 'flip_h', false))
  }, [copyParams])

  const save = () => {
    if (!onCreateCopy) return
    const effCrop = cropPercent ?? inherited ?? { x: 0, y: 0, width: 100, height: 100 }
    onCreateCopy({
      kind: 'image_edit',
      defaultTitle: '图片编辑',
      params: {
        crop: effCrop,
        rotation,
        zoom,
        flip_h: flipH,
        cropped_pixels: cropPixels,
      },
    })
  }

  return {
    editing,
    setEditing,
    crop,
    setCrop,
    zoom,
    setZoom,
    rotation,
    setRotation,
    flipH,
    setFlipH,
    cropPercent,
    setCropPercent,
    cropPixels,
    setCropPixels,
    zoomIn: () => setZoom((v) => +(v + 0.2).toFixed(2)),
    zoomOut: () => setZoom((v) => +Math.max(0.1, v - 0.2).toFixed(2)),
    rotate: () => setRotation((r) => (r + 90) % 360),
    flip: () => setFlipH((v) => !v),
    reset: () => {
      setCrop({ x: 0, y: 0 })
      setZoom(1)
      setRotation(0)
      setFlipH(false)
      setCropPercent(null)
      setCropPixels(null)
    },
    save,
  }
}