import * as React from 'react'

import { type CropArea } from '@/features/reader/ImageViewer'

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
const MIN_SELECT = 3 // 最小框选宽度/高度（百分比）

interface Rect {
  x: number
  y: number
  w: number
  h: number
}

type DragMode = 'create' | 'move' | 'resize'

/**
 * 自由拖拽框选裁剪组件（canvas 覆盖层）。
 *
 * 与查看态完全一致的显示：图片按 `max-h-[95%] max-w-[95%] object-contain` + 当前 zoom 渲染，
 * **进入裁剪时不自动出现选区框**，用户用鼠标拖动在图片上画出一个选区。
 * 选区用覆盖层 canvas 绘制（暗化框外 + 边框 + 尺寸标注），坐标换算基于图片实际显示矩形 → 图片相对百分比（0–100）。
 *
 * 交互：
 * - 在空处按下并拖动 → 新建选区框；
 * - 已存在选区时，在框内拖动 → 整体移动；拖右下角小方块 → 调整大小；
 * - 松开后通过 onCropChange / onCropComplete 回报百分比选区。
 */
export function FreeSelectCrop({
  src,
  zoom = 1,
  onCropChange,
  onCropComplete,
}: {
  src: string
  /** 显示缩放倍率（1=适合容器），与查看态一致，避免进入裁剪时图片突变。 */
  zoom?: number
  onCropChange: (percent: CropArea) => void
  onCropComplete: (percent: CropArea) => void
}) {
  const containerRef = React.useRef<HTMLDivElement>(null)
  const canvasRef = React.useRef<HTMLCanvasElement>(null)
  const imgRef = React.useRef<HTMLImageElement>(null)

  // 选区以图片相对百分比存储；进入裁剪时不自动生成框。
  const [sel, setSel] = React.useState<CropArea | null>(null)
  const selRef = React.useRef<CropArea | null>(null)
  const dragRef = React.useRef<{ mode: DragMode; startX: number; startY: number; orig: CropArea | null } | null>(null)
  const imgBoxRef = React.useRef<Rect | null>(null) // 图片在容器内的显示矩形（容器坐标）

  /** 测量图片在容器内的显示矩形（含缩放后的实际盒子）。 */
  const measureImgBox = React.useCallback(() => {
    const container = containerRef.current
    const img = imgRef.current
    if (!container || !img || !img.naturalWidth) return
    const cr = container.getBoundingClientRect()
    const ir = img.getBoundingClientRect()
    imgBoxRef.current = {
      x: ir.left - cr.left,
      y: ir.top - cr.top,
      w: ir.width,
      h: ir.height,
    }
  }, [])

  // 容器尺寸变化 / 图片加载后重新测量并画一帧
  React.useEffect(() => {
    const container = containerRef.current
    const img = imgRef.current
    if (!container || !img) return
    const ro = new ResizeObserver(measureImgBox)
    ro.observe(container)
    measureImgBox()
    return () => ro.disconnect()
  }, [measureImgBox, zoom])

  /** 把容器内坐标换算成图片相对百分比；超出/不在图片内返回 null。 */
  const toPercent = React.useCallback((mx: number, my: number): CropArea | null => {
    const b = imgBoxRef.current
    if (!b || b.w <= 0 || b.h <= 0) return null
    return {
      x: +(((mx - b.x) / b.w) * 100).toFixed(2),
      y: +(((my - b.y) / b.h) * 100).toFixed(2),
      width: 0,
      height: 0,
    }
  }, [])

  const normPercent = React.useCallback((x: number, y: number, w: number, h: number): CropArea => ({
    x: +clamp(x, 0, 100).toFixed(2),
    y: +clamp(y, 0, 100).toFixed(2),
    width: +clamp(w, MIN_SELECT, 100 - clamp(x, 0, 100)).toFixed(2),
    height: +clamp(h, MIN_SELECT, 100 - clamp(y, 0, 100)).toFixed(2),
  }), [])

  const syncSel = React.useCallback((a: CropArea) => {
    selRef.current = a
    setSel(a)
  }, [])

  // 画布绘制：暗化框外 + 虚线框 + 尺寸标注
  const draw = React.useCallback(() => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container) return
    const dpr = window.devicePixelRatio || 1
    const cw = container.clientWidth
    const ch = container.clientHeight
    if (canvas.width !== cw * dpr || canvas.height !== ch * dpr) {
      canvas.width = cw * dpr
      canvas.height = ch * dpr
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, cw, ch)
    const a = selRef.current
    const b = imgBoxRef.current
    if (!a || !b) return
    const r: Rect = {
      x: b.x + (a.x / 100) * b.w,
      y: b.y + (a.y / 100) * b.h,
      w: (a.width / 100) * b.w,
      h: (a.height / 100) * b.h,
    }
    // 暗化框外区域
    ctx.fillStyle = 'rgba(0,0,0,0.45)'
    ctx.fillRect(0, 0, cw, ch)
    ctx.clearRect(r.x, r.y, r.w, r.h)
    // 边框
    ctx.strokeStyle = 'rgba(255,255,255,0.95)'
    ctx.lineWidth = 1.5
    ctx.setLineDash([5, 4])
    ctx.strokeRect(r.x + 0.75, r.y + 0.75, r.w, r.h)
    ctx.setLineDash([])
    // 右下角缩放手柄
    ctx.fillStyle = '#fff'
    ctx.fillRect(r.x + r.w - 6, r.y + r.h - 6, 6, 6)
    // 尺寸标注
    ctx.fillStyle = 'rgba(0,0,0,0.7)'
    ctx.fillRect(r.x, Math.max(0, r.y - 20), 96, 18)
    ctx.fillStyle = '#fff'
    ctx.font = '12px sans-serif'
    ctx.fillText(`${Math.round(a.width)}×${Math.round(a.height)}%`, r.x + 4, Math.max(13, r.y - 6))
  }, [])

  React.useEffect(() => {
    draw()
  }, [draw, sel])

  const getPos = (e: MouseEvent | React.MouseEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  const onDown = (e: React.MouseEvent) => {
    e.preventDefault()
    const { x, y } = getPos(e)
    const cur = selRef.current
    const b = imgBoxRef.current
    if (!b) return
    const r = cur
      ? { x: b.x + (cur.x / 100) * b.w, y: b.y + (cur.y / 100) * b.h, w: (cur.width / 100) * b.w, h: (cur.height / 100) * b.h }
      : null
    // 命中右下角手柄 → resize；命中框内 → move；否则 create
    if (r && x >= r.x + r.w - 10 && x <= r.x + r.w + 6 && y >= r.y + r.h - 10 && y <= r.y + r.h + 6) {
      dragRef.current = { mode: 'resize', startX: x, startY: y, orig: { ...cur! } }
      return
    }
    if (r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
      dragRef.current = { mode: 'move', startX: x, startY: y, orig: { ...cur! } }
      return
    }
    // 新建框：从点击点开始
    const p = toPercent(x, y)
    dragRef.current = { mode: 'create', startX: x, startY: y, orig: p }
    syncSel(p ? normPercent(p.x, p.y, 0, 0) : { x: 0, y: 0, width: 0, height: 0 })
  }

  const onMove = (e: MouseEvent) => {
    const d = dragRef.current
    if (!d) return
    const { x, y } = getPos(e)
    if (d.mode === 'create') {
      const start = d.orig as CropArea
      const px = ((x - imgBoxRef.current!.x) / imgBoxRef.current!.w) * 100
      const py = ((y - imgBoxRef.current!.y) / imgBoxRef.current!.h) * 100
      syncSel(normPercent(start.x, start.y, px - start.x, py - start.y))
      return
    }
    const cur = selRef.current
    if (!cur) return
    const dx = x - d.startX
    const dy = y - d.startY
    const b = imgBoxRef.current!
    const dpx = (dx / b.w) * 100
    const dpy = (dy / b.h) * 100
    if (d.mode === 'move') {
      const o = d.orig as CropArea
      syncSel(normPercent(o.x + dpx, o.y + dpy, o.width, o.height))
    } else if (d.mode === 'resize') {
      const o = d.orig as CropArea
      syncSel(normPercent(o.x, o.y, o.width + dpx, o.height + dpy))
    }
  }

  const onUp = () => {
    const d = dragRef.current
    dragRef.current = null
    const s = selRef.current
    if (d && s && s.width >= MIN_SELECT && s.height >= MIN_SELECT) {
      onCropChange(s)
      onCropComplete(s)
    } else if (!s || s.width === 0) {
      // 未画框（单击）：清空选区，保持无框状态
      selRef.current = null
      setSel(null)
    }
  }

  React.useEffect(() => {
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full select-none overflow-hidden"
      style={{ cursor: 'crosshair' }}
    >
      {/* 与查看态一致的图片显示（95% contain + 当前 zoom），确保点击裁剪后大小不突变 */}
      <div className="absolute inset-0 flex items-center justify-center">
        <img
          ref={imgRef}
          src={src}
          alt=""
          draggable={false}
          onLoad={measureImgBox}
          className="max-h-[95%] max-w-[95%] object-contain select-none"
          style={{ transform: `scale(${zoom})` }}
        />
      </div>
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full touch-none"
        onMouseDown={onDown}
      />
      <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded bg-black/60 px-3 py-1 text-xs text-white/90">
        按住鼠标左键在图片上拖动，框出要保留的区域；松开后可拖框或拉右下角调整
      </div>
    </div>
  )
}