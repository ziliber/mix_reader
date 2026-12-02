import * as React from 'react'

import { type CropArea } from '@/features/reader/ImageViewer'

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
const MIN_SELECT = 8

interface Rect {
  x: number
  y: number
  w: number
  h: number
}

interface FitBox {
  x: number
  y: number
  w: number
  h: number
}

type DragMode = 'create' | 'move' | 'resize'

/**
 * 自由拖拽框选裁剪组件（替代 react-easy-crop）。
 *
 * 交互与市面主流工具一致：
 * - 进入编辑态后，鼠标在图片上按住并拖动，拖出一个半透明选区框；
 * - 松开后选区固定，可拖动框体整体移动，或拖动右下角调整大小；
 * - 通过 onCropChange / onCropComplete 以图片相对百分比（0–100）回报选区。
 *
 * 框选基于原图完整显示（object-contain），旋转/缩放/翻转不参与，保证坐标换算准确。
 */
export function FreeSelectCrop({
  src,
  initialCrop,
  zoom = 1,
  onCropChange,
  onCropComplete,
}: {
  src: string
  initialCrop?: CropArea | null
  /** 显示缩放倍率（1=适合容器）。传入当前查看缩放，避免进入裁剪态时图片突然变化。 */
  zoom?: number
  onCropChange: (percent: CropArea) => void
  onCropComplete: (percent: CropArea) => void
}) {
  const containerRef = React.useRef<HTMLDivElement>(null)
  const imgRef = React.useRef<HTMLImageElement>(null)
  const fitRef = React.useRef<FitBox | null>(null)
  const [fit, setFit] = React.useState<FitBox | null>(null)
  const [sel, setSel] = React.useState<Rect | null>(null)
  const selRef = React.useRef<Rect | null>(null)
  const dragRef = React.useRef<{ mode: DragMode; startX: number; startY: number; orig: Rect } | null>(null)

  const syncSel = (r: Rect) => {
    selRef.current = r
    setSel(r)
  }

  // ---- 布局计算：图片 object-contain 的显示矩形 ----
  React.useEffect(() => {
    const el = containerRef.current
    const img = imgRef.current
    if (!el || !img) return

    const measure = () => {
      if (!img.naturalWidth) return
      const cw = el.clientWidth
      const ch = el.clientHeight
      const baseScale = Math.min(cw / img.naturalWidth, ch / img.naturalHeight)
      const z = zoom && zoom > 0 ? zoom : 1
      // 适配坐标系：显示尺寸乘以 zoom，并居中。容器 overflow-hidden 截去超出部分。
      const w = img.naturalWidth * baseScale * z
      const h = img.naturalHeight * baseScale * z
      const box: FitBox = { x: (cw - w) / 2, y: (ch - h) / 2, w, h }
      fitRef.current = box
      setFit(box)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [zoom])

  // 首次建立选区（默认全图）
  React.useEffect(() => {
    if (!fit || selRef.current) return
    const r: Rect = { x: fit.x, y: fit.y, w: fit.w, h: fit.h }
    syncSel(r)
  }, [fit])

  const toPercent = React.useCallback((r: Rect): CropArea => {
    const f = fitRef.current
    if (!f) return { x: 0, y: 0, width: 100, height: 100 }
    return {
      x: +clamp(((r.x - f.x) / f.w) * 100, 0, 100).toFixed(2),
      y: +clamp(((r.y - f.y) / f.h) * 100, 0, 100).toFixed(2),
      width: +clamp((r.w / f.w) * 100, 0, 100).toFixed(2),
      height: +clamp((r.h / f.h) * 100, 0, 100).toFixed(2),
    }
  }, [])

  const report = React.useCallback(
    (r: Rect) => {
      const p = toPercent(r)
      onCropChange(p)
      onCropComplete(p)
    },
    [toPercent, onCropChange, onCropComplete],
  )

  const normToFit = React.useCallback((x: number, y: number, w: number, h: number): Rect => {
    let r: Rect = { x, y, w, h }
    const f = fitRef.current
    if (f) {
      r.x = clamp(x, f.x, f.x + f.w - MIN_SELECT)
      r.y = clamp(y, f.y, f.y + f.h - MIN_SELECT)
      r.w = clamp(w, MIN_SELECT, f.x + f.w - r.x)
      r.h = clamp(h, MIN_SELECT, f.y + f.h - r.y)
    }
    return r
  }, [])

  const getPos = (e: MouseEvent | React.MouseEvent) => {
    const rect = containerRef.current!.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  // ---- 拖拽处理（window 级，保证拖出容器也生效）----
  const onDown = (e: React.MouseEvent) => {
    if (!fitRef.current) return
    e.preventDefault()
    const { x, y } = getPos(e)
    dragRef.current = { mode: 'create', startX: x, startY: y, orig: { x, y, w: 0, h: 0 } }
  }

  const onSelDown = (e: React.MouseEvent, mode: DragMode) => {
    if (!selRef.current) return
    e.preventDefault()
    e.stopPropagation()
    const { x, y } = getPos(e)
    dragRef.current = { mode, startX: x, startY: y, orig: { ...selRef.current } }
  }

  React.useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const d = dragRef.current
      if (!d || !containerRef.current) return
      const { x, y } = getPos(e)

      if (d.mode === 'create') {
        const nx = Math.min(d.startX, x)
        const ny = Math.min(d.startY, y)
        const ra = normToFit(nx, ny, Math.abs(x - d.startX), Math.abs(y - d.startY))
        if (d.startX !== x || d.startY !== y) syncSel(ra)
        return
      }
      const s = selRef.current
      if (!s) return
      const dx = x - d.startX
      const dy = y - d.startY
      if (d.mode === 'move') {
        syncSel(normToFit(d.orig.x + dx, d.orig.y + dy, d.orig.w, d.orig.h))
      } else if (d.mode === 'resize') {
        const r = normToFit(d.orig.x, d.orig.y, d.orig.w + dx, d.orig.h + dy)
        // 右下角缩放：保持左上角不变
        const f = fitRef.current
        const nx = f ? clamp(d.orig.x, f.x, f.x + f.w - MIN_SELECT) : d.orig.x
        const ny = f ? clamp(d.orig.y, f.y, f.y + f.h - MIN_SELECT) : d.orig.y
        syncSel({ x: nx, y: ny, w: r.w, h: r.h })
      }
    }
    const onUp = (e: MouseEvent) => {
      const d = dragRef.current
      dragRef.current = null
      void e
      if (!d) return
      const s = selRef.current
      if (s) report(s)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report, normToFit])

  // ---- 初始裁剪区：仅首次应用一次（进入编辑态时），容器 resize 不覆盖用户选区 ----
  const appliedInitRef = React.useRef(false)
  React.useEffect(() => {
    if (!initialCrop || !fit || appliedInitRef.current) return
    appliedInitRef.current = true
    const f = fitRef.current!
    syncSel({
      x: f.x + (initialCrop.x / 100) * f.w,
      y: f.y + (initialCrop.y / 100) * f.h,
      w: (initialCrop.width / 100) * f.w,
      h: (initialCrop.height / 100) * f.h,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCrop, fit])

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full select-none overflow-hidden"
      style={{ cursor: 'crosshair' }}
      onMouseDown={onDown}
    >
      <img
        ref={imgRef}
        src={src}
        alt=""
        draggable={false}
        className="pointer-events-none absolute select-none object-contain"
        style={fit ? { left: fit.x, top: fit.y, width: fit.w, height: fit.h } : undefined}
      />
      {sel && (
        <div
          className="absolute border-2 border-white/90 bg-white/15 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.4)]"
          style={{ left: sel.x, top: sel.y, width: sel.w, height: sel.h, cursor: 'move' }}
          onMouseDown={(e) => onSelDown(e, 'move')}
        >
          <div
            className="absolute -top-6 left-0 rounded bg-black/70 px-1.5 py-0.5 text-[11px] text-white whitespace-nowrap"
            style={{ minWidth: 56, textAlign: 'center' }}
          >
            {fit ? `${Math.round((sel.w / fit.w) * 100)}×${Math.round((sel.h / fit.h) * 100)}%` : ''}
          </div>
          <div
            className="absolute right-0 bottom-0 size-4 cursor-nwse-resize border-r-4 border-b-4 border-white/90"
            onMouseDown={(e) => onSelDown(e, 'resize')}
          />
        </div>
      )}
      <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded bg-black/60 px-3 py-1 text-xs text-white/90">
        按住鼠标拖动框选要保留的区域，松开后可拖框或拉右下角调整
      </div>
    </div>
  )
}