import * as React from 'react'
import { RotateCw } from 'lucide-react'

import { FreeSelectCrop } from '@/features/reader/FreeSelectCrop'
import { type OnCreateCopy, param } from '@/features/copies/types'
import { contentUrl } from '@/lib/api'

/** crop 使用百分比单位：0–100，分别表示相对图片宽度/高度的比例，可由 initialCroppedAreaPercentages 原样恢复。 */
export type CropArea = { x: number; y: number; width: number; height: number }

/** 编辑子阶段：select=框选；preview=已应用裁剪/旋转后的预览。 */
export type EditStage = 'select' | 'preview'

/** 图片编辑状态全部提升到父级（ReaderPage），标题栏工具条直接操作，ImageViewer 内不放任何悬浮层（框选除外）。 */
export interface ImageEditState {
  editing: boolean
  setEditing: (v: boolean) => void
  /** 当前编辑子阶段。 */
  stage: EditStage
  setStage: (s: EditStage) => void
  /** 是否已应用过一次裁剪/编辑（决定「创建副本」是否可点）。 */
  applied: boolean
  zoom: number
  setZoom: (z: number | ((prev: number) => number)) => void
  /** 任意角度旋转（0–360）。 */
  rotation: number
  /** 写入角度（用于滑块/输入框）。 */
  setRotation: (r: number | ((prev: number) => number)) => void
  flipH: boolean
  setFlipH: (v: boolean) => void
  /** 是否处于“旋转模式”（进入后才显示旋转控件）。 */
  rotateMode: boolean
  setRotateMode: (v: boolean | ((prev: boolean) => boolean)) => void
  /** 当前/已预览的裁剪区。 */
  cropPercent: CropArea | null
  setCropPercent: (a: CropArea | null) => void
  zoomIn: () => void
  zoomOut: () => void
  flip: () => void
  reset: () => void
  /** 应用当前框选到预览（进入预览阶段并发起裁剪历史）。 */
  applyCrop: () => void
  /** Ctrl+Z / 撤销一次，返回是否还有可撤销历史。 */
  undo: () => boolean
  canUndo: boolean
  /** 创建副本（生成 intent，由父级弹创建框）。需已应用内容才可点。 */
  createCopy: () => void
  /** 应用后的显示参数（供预览支路渲染）。 */
  previewRotation: number
  previewFlipH: boolean
}

/** 图片 / 动图渲染组件（受控）。 */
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
  const cp = copyParams ?? {}
  const editing = edit?.editing ?? false
  const stage = edit?.stage ?? 'select'
  // 展示参数：编辑中（含副本的编辑态）用实时 rotation/flip；否则用副本参数或已应用预览值。
  const rotation = (editing || !readonly) && edit
    ? edit.rotation
    : (edit?.previewRotation ?? param<number>(cp, 'rotation', 0))
  const flipH = (editing || !readonly) && edit
    ? edit.flipH
    : (edit?.previewFlipH ?? param<boolean>(cp, 'flip_h', false))
  const zoom = edit?.zoom ?? param<number>(cp, 'zoom', 1)
  const area = (edit?.applied ? edit?.cropPercent : null) ?? inherited

  // 非裁剪（查看）态下，放大后可用鼠标拖动平移图片。
  const [pan, setPan] = React.useState({ x: 0, y: 0 })
  const dragRef = React.useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null)
  const displayRef = React.useRef<HTMLDivElement>(null)
  const imgElRef = React.useRef<HTMLImageElement>(null)
  // 依据图片实际渲染尺寸（含 transform）与容器尺寸钳制位移，防止拖出视野。
  const clampPan = React.useCallback(
    (t: { x: number; y: number }) => {
      const wrap = displayRef.current
      const img = imgElRef.current
      if (!wrap || !img) return t
      const ir = img.getBoundingClientRect()
      const wr = wrap.getBoundingClientRect()
      const ex = Math.max(0, (ir.width - wr.width) / 2)
      const ey = Math.max(0, (ir.height - wr.height) / 2)
      return { x: Math.min(ex, Math.max(-ex, t.x)), y: Math.min(ey, Math.max(-ey, t.y)) }
    },
    [zoom],
  )
  React.useEffect(() => {
    if (editing) setPan({ x: 0, y: 0 })
  }, [editing])
  const beginDrag = React.useCallback((e: React.MouseEvent) => {
    if (e.button !== 0) return
    e.preventDefault()
    dragRef.current = { sx: e.clientX, sy: e.clientY, ox: pan.x, oy: pan.y }
    document.body.style.cursor = 'grabbing'
  }, [pan])
  const moveDrag = React.useCallback((clientX: number, clientY: number) => {
    const d = dragRef.current
    if (!d) return
    setPan(clampPan({ x: d.ox + (clientX - d.sx), y: d.oy + (clientY - d.sy) }))
  }, [clampPan])
  const endDrag = React.useCallback(() => {
    dragRef.current = null
    document.body.style.cursor = ''
  }, [])
  React.useEffect(() => {
    const onMove = (e: MouseEvent) => moveDrag(e.clientX, e.clientY)
    const onUp = () => endDrag()
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [moveDrag, endDrag])

  // 裁剪/预览变换：将「框内区域」平移居中并仅保留该区域，**不放大**——
// 以与查看态相同的缩放比例显示，裁剪框外部分被溢出裁掉，避免应用裁剪后图片突"被放大"。
  const cropTransform: React.CSSProperties = area
    ? {
        transform: `translate(${50 - (area.x + area.width / 2)}%, ${50 - (area.y + area.height / 2)}%) scale(${zoom}) rotate(${rotation}deg) scaleX(${flipH ? -1 : 1})`,
        transformOrigin: 'center',
    }
    : {
        transform: `rotate(${rotation}deg) scaleX(${flipH ? -1 : 1})`,
    }

  // 查看态通用显示：有裁剪则用裁剪变换；否则放大后叠加拖动平移。
  const plainStyle: React.CSSProperties =
    area != null
      ? cropTransform
      : {
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom}) rotate(${rotation}deg) scaleX(${flipH ? -1 : 1})`,
          transformOrigin: 'center',
        }

  // 鼠标滚轮缩放：查看/预览阶段用原生非被动监听（确保 preventDefault 生效）。
  React.useEffect(() => {
    const el = displayRef.current
    if (!el || !edit) return
    const onWheel = (e: WheelEvent) => {
      // 进入编辑·框选阶段不拦截滚轮（避免干扰拖框）
      if (edit.editing && edit.stage === 'select') return
      e.preventDefault()
      const factor = e.deltaY > 0 ? 0.9 : 1.1
      edit.setZoom((z) => +Math.max(0.1, z * factor).toFixed(4))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [edit])

  return (
    <div className="flex h-full flex-col bg-neutral-950 dark:bg-black">
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {/* 编辑·框选阶段（原件与副本均可编辑） */}
        {editing && stage === 'select' && edit ? (
          <FreeSelectCrop
            src={contentUrl(fileId)}
            zoom={edit.zoom}
            onCropChange={(a) => edit.setCropPercent(a)}
            onCropComplete={(a) => edit.setCropPercent(a)}
          />
        ) : (
          /* 编辑·预览阶段 / 查看态（原件或副本） */
          <div
            ref={displayRef}
            className={`flex h-full w-full items-center justify-center overflow-hidden ${!editing && zoom > 1 ? 'cursor-grab' : ''}`}
            onMouseDown={beginDrag}
          >
            <img
              ref={imgElRef}
              src={contentUrl(fileId)}
              alt={name}
              draggable={false}
              className="max-h-[95%] max-w-[95%] select-none object-contain"
              style={
                editing && stage === 'preview' && edit?.cropPercent
                  ? cropTransform
                  : plainStyle
              }
            />
          </div>
        )}
        {/* 预览阶段提示 */}
        {editing && stage === 'preview' && (
          <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded bg-black/60 px-3 py-1 text-xs text-white/90">
            {edit?.cropPercent
              ? `裁剪已应用：${Math.round(edit.cropPercent.width)}×${Math.round(edit.cropPercent.height)}% · Ctrl+Z 撤销`
              : '旋转角度可拖动滑块或直接输入 · Ctrl+Z 撤销'}
          </div>
        )}
      {/* 旋转模式提示 */}
        {!editing && edit?.rotateMode && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 rounded bg-black/70 px-3 py-1 text-xs text-white/90">
            <RotateCw className="size-3.5" />
            旋转模式 · ← / → 调整角度 · 再次点击旋转按钮退出
          </div>
        )}
      </div>
      {readonly && !editing && (
        <div className="shrink-0 border-t border-white/10 px-3 py-1.5 text-center text-xs text-neutral-400">
          图片编辑副本 · 裁剪 {Math.round(area?.width ?? 100)}% · 旋转 {Math.round(rotation)}°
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
  const [editing, _setEditing] = React.useState(false)
  const [stage, setStage] = React.useState<EditStage>('select')
  const [applied, setApplied] = React.useState(false)
  const [zoom, setZoom] = React.useState(1)
  const [rotation, setRotation] = React.useState(0)
  const [flipH, setFlipH] = React.useState(false)
  const [rotateMode, setRotateMode] = React.useState(false)
  const [cropPercent, setCropPercent] = React.useState<CropArea | null>(null)
  const [history, setHistory] = React.useState<CropArea[]>([])
  const [displayRotation, setDisplayRotation] = React.useState(0)
  const [displayFlipH, setDisplayFlipH] = React.useState(false)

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

  // 进入编辑态：进入框选裁剪。为让“点击裁剪”后图片缩放不突变，
  // 保留当前 zoom（不重置），并用 FreeSelectCrop 以该 zoom 显示原图；
  // 仅清空历史、已应用标记与裁剪选区，旋转/翻转则在裁剪间保持。
  const setEditing = React.useCallback((v: boolean) => {
    if (v) {
      setStage('select')
      setApplied(false)
      setHistory([])
      setCropPercent(null)
      setDisplayRotation(rotation)
      setDisplayFlipH(flipH)
      setRotateMode(false)
    }
    _setEditing(v)
  }, [rotation, flipH])

  /** 应用当前框选到预览：记录历史，进入预览阶段。 */
  const applyCrop = () => {
    if (!cropPercent) return
    setHistory((h) => {
      // 只记录每次「应用」的裁剪，用于撤销
      const last = h[h.length - 1]
      if (last && last.x === cropPercent.x && last.y === cropPercent.y && last.width === cropPercent.width && last.height === cropPercent.height) {
        return h
      }
      return [...h, cropPercent]
    })
    setDisplayRotation(rotation)
    setDisplayFlipH(flipH)
    setApplied(true)
    setStage('preview')
  }

  const canUndo = history.length > 0

  /** Ctrl+Z / 撤销一次裁剪应用。 */
  const undo = () => {
    if (history.length === 0) return false
    const h = [...history]
    const prev = h.pop()
    setHistory(h)
    if (prev) {
      // 回到上一步裁剪（仍停留预览）
      setCropPercent(prev)
      setApplied(true)
    } else {
      // 撤销到初始：清空裁剪，回到框选
      setCropPercent(null)
      setApplied(false)
      setStage('select')
    }
    return h.length > 0
  }

  /**
   * 创建副本：把当前编辑结果（裁剪 + 旋转 + 翻转）交给父级弹出创建框。
   * 任何状态下都可创建：已应用裁剪用裁剪区，否则用全图，始终带上当前缩放/旋转/翻转。
   */
  const createCopy = () => {
    if (!onCreateCopy) return
    // 已应用裁剪：用裁剪区；未应用裁剪但做了旋转/翻转：rot/flip 生效，crop 用全图
    const effCrop =
      applied && cropPercent
        ? cropPercent
        : inherited ?? { x: 0, y: 0, width: 100, height: 100 }
    onCreateCopy({
      kind: 'image_edit',
      defaultTitle: '图片编辑',
      params: {
        crop: effCrop,
        rotation: Math.round(rotation * 10) / 10,
        zoom,
        flip_h: flipH,
      },
    })
  }

  return {
    editing,
    setEditing,
    stage,
    setStage,
    applied,
    zoom,
    setZoom,
    rotation,
    setRotation,
    flipH,
    setFlipH,
    rotateMode,
    setRotateMode,
    cropPercent,
    setCropPercent,
    zoomIn: () => setZoom((v) => +(v + 0.2).toFixed(2)),
    zoomOut: () => setZoom((v) => +Math.max(0.1, v - 0.2).toFixed(2)),
    flip: () => setFlipH((v) => !v),
    reset: () => {
      setCropPercent(null)
      setZoom(1)
      setRotation(0)
      setFlipH(false)
      setRotateMode(false)
      setHistory([])
      setApplied(false)
      setStage('select')
      setDisplayRotation(0)
      setDisplayFlipH(false)
    },
    applyCrop,
    undo,
    canUndo,
    createCopy,
    previewRotation: displayRotation,
    previewFlipH: displayFlipH,
  }
}