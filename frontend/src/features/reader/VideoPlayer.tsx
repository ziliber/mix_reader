import * as React from 'react'
import { Video, VideoPlayer as VideoJsProvider } from '@videojs/react/video'
import { Copy, Maximize, Minimize2, Repeat, Scan, Volume2, VolumeX } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { type OnCreateCopy, param } from '@/features/copies/types'
import { useVideoAbLoop, type AbLoop, formatTime } from '@/hooks/useVideoAbLoop'
import { contentUrl } from '@/lib/api'

const RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3]

// 倍速可调范围（0.1 步进）
const MIN_RATE = 0.1
const MAX_RATE = 4
const round10 = (n: number) => Math.round(n * 10) / 10

/** 视频显示方式：contain=保持原缩放(黑边)；cover=铺满区域(裁切)；original=原始尺寸(可拖动)。 */
type VideoFit = 'contain' | 'cover' | 'original'
const FIT_KEY = 'mix-reader:video-fit'
const readFit = (): VideoFit => {
  try {
    const v = window.localStorage.getItem(FIT_KEY)
    if (v === 'cover' || v === 'original') return v
  } catch {
    /* ignore */
  }
  return 'contain'
}

// ---------- 视频快捷键（PotPlayer 风格）----------
// C 加速 +0.1 / Z 减速 -0.1 / X 恢复 1.0
// [ 设置循环开始（再按取消） / ] 设置循环结尾（再按取消）
// 使用 window 级监听 + “最后激活的播放器”路由，避开 video.js 焦点层级，
// 且分屏多视频时也只响应最近点击的那个。
type VideoKeyHandler = { current: (e: KeyboardEvent) => void }
let activeVideoKeyHandler: React.RefObject<VideoKeyHandler> | null = null
function setActiveVideoHandler(h: React.RefObject<VideoKeyHandler> | null) {
  activeVideoKeyHandler = h
}
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement | null
    // 输入类元素内不响应快捷键，避免打字时误触发
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) {
      return
    }
    activeVideoKeyHandler?.current?.current(e)
  })
}

export interface VideoEditParams {
  ab?: AbLoop
  playback_rate?: number
  crop?: { x: number; y: number; width: number; height: number } // 归一化 0..1
  muted?: boolean
}

/** 视频：video.js 10 的 VideoPlayer(provider) + Video(原生元素，转发 ref)。
 *  默认静音；AB 循环用自实现 hook（timeupdate 到 B 点回跳）；倍速、裁剪覆盖层自实现。
 *  传入 copyParams 时按副本参数只读渲染，不导出文件（Q5）。 */
export function VideoPlayer({
  fileId,
  name,
  rate,
  muted,
  onRateChange,
  onMutedChange,
  onCreateCopy,
  copyParams,
}: {
  fileId: string
  name: string
  rate: number
  muted: boolean
  onRateChange: (r: number) => void
  onMutedChange: (m: boolean) => void
  onCreateCopy?: OnCreateCopy
  copyParams?: Record<string, unknown>
}) {
  const readonly = !!copyParams
  const videoRef = React.useRef<HTMLVideoElement>(null)
  const [duration, setDuration] = React.useState(0)
  const [current, setCurrent] = React.useState(0)

  // 编辑态：AB 循环参数本地维护；只读态：取自副本链合并参数。
  const inheritedAb = copyParams
    ? param<AbLoop | undefined>(copyParams, 'ab', undefined)
    : undefined
  const [ab, setAb] = React.useState<AbLoop>({ a: 0, b: 0, enabled: false })
  const [crop, setCrop] = React.useState<{ x: number; y: number; width: number; height: number }>(
    { x: 0, y: 0, width: 1, height: 1 },
  )
  const [fit, setFit] = React.useState<VideoFit>(readFit)

  const cycleFit = React.useCallback(() => {
    setFit((f) => {
      const next: VideoFit = f === 'contain' ? 'cover' : f === 'cover' ? 'original' : 'contain'
      try {
        window.localStorage.setItem(FIT_KEY, next)
      } catch {
        /* ignore */
      }
      return next
    })
  }, [])

  // ---------- 视频快捷键（C/Z/X 倍速，[/] 循环区间，PotPlayer 风格）----------
  // 通过 stable ref 对象路由，避免 stale 闭包；window 级监听 + “最后激活的播放器”，
  // 分屏多视频时只响应最近点击的那个。
  const currentRef = React.useRef(current)
  currentRef.current = current
  const keyHandlerRef = React.useRef<VideoKeyHandler>({ current: () => {} })
  keyHandlerRef.current.current = (e: KeyboardEvent) => {
    if (readonly) return
    const key = e.key
    if (key === 'c' || key === 'C') {
      e.preventDefault()
      onRateChange(round10(Math.min(MAX_RATE, rate + 0.1)))
      return
    }
    if (key === 'z' || key === 'Z') {
      e.preventDefault()
      onRateChange(round10(Math.max(MIN_RATE, rate - 0.1)))
      return
    }
    if (key === 'x' || key === 'X') {
      e.preventDefault()
      onRateChange(1)
      return
    }
    const cur = currentRef.current
    if (key === '[') {
      e.preventDefault()
      // 再按一次（当前位置≈已设开始点）则取消开始点，否则设为开始点
      if (ab.a > 0 && Math.abs(cur - ab.a) < 0.5) {
        setAb((v) => ({ ...v, a: 0, enabled: false }))
      } else {
        setAb((v) => ({ a: round10(cur), b: v.b, enabled: v.b > cur }))
      }
      return
    }
    if (key === ']') {
      e.preventDefault()
      // 再按一次（当前位置≈已设结尾点）则取消结尾点，否则设为结尾点
      if (ab.b > 0 && Math.abs(cur - ab.b) < 0.5) {
        setAb((v) => ({ ...v, b: 0, enabled: false }))
      } else {
        setAb((v) => ({ a: v.a, b: round10(cur), enabled: v.a < cur }))
      }
    }
  }

  const handleActivate = () => setActiveVideoHandler(keyHandlerRef)
  const handleDeactivate = () => {
    if (activeVideoKeyHandler === keyHandlerRef) setActiveVideoHandler(null)
  }
  React.useEffect(() => () => handleDeactivate(), [])

  const effectiveRate = readonly
    ? param<number>(copyParams ?? {}, 'playback_rate', rate)
    : rate
  const effectiveMuted = readonly
    ? param<boolean>(copyParams ?? {}, 'muted', muted)
    : muted
  const effectiveAb = readonly ? inheritedAb : ab
  const effectiveCrop = readonly
    ? param<VideoEditParams['crop']>(copyParams ?? {}, 'crop', { x: 0, y: 0, width: 1, height: 1 })
    : crop

  React.useEffect(() => {
    if (!copyParams) return
    setCrop(param(copyParams, 'crop', { x: 0, y: 0, width: 1, height: 1 }))
    const parentAb = param<AbLoop | undefined>(copyParams, 'ab', undefined)
    if (parentAb) setAb(parentAb)
  }, [copyParams])

  useVideoAbLoop(videoRef, effectiveAb)

  React.useEffect(() => {
    const el = videoRef.current
    if (el) el.playbackRate = effectiveRate
  }, [effectiveRate])
  React.useEffect(() => {
    const el = videoRef.current
    if (el) el.muted = effectiveMuted
  }, [effectiveMuted])

  const setA = () => setAb((v) => ({ ...v, a: current }))
  const setB = () => setAb((v) => ({ ...v, b: current, enabled: v.b > 0 || v.enabled }))

  const save = () => {
    if (!onCreateCopy) return
    onCreateCopy({
      kind: 'video_edit',
      defaultTitle: `视频编辑 · ${name}`,
      params: {
        ab,
        playback_rate: rate,
        crop,
        muted,
      },
    })
  }

  // 裁剪覆盖层：用四条遮罩遮住裁剪框之外区域（仅显示，不导出 Q5）。
  const cropBox = effectiveCrop ?? { x: 0, y: 0, width: 1, height: 1 }
  const hasCrop = cropBox.width < 0.999 || cropBox.height < 0.999 || cropBox.x > 0 || cropBox.y > 0
  const overlay = hasCrop
    ? {
        top: { left: 0, top: 0, width: '100%', height: `${cropBox.y * 100}%` },
        bottom: { left: 0, top: `${(cropBox.y + cropBox.height) * 100}%`, width: '100%', height: `${(1 - cropBox.y - cropBox.height) * 100}%` },
        left: { left: 0, top: `${cropBox.y * 100}%`, width: `${cropBox.x * 100}%`, height: `${cropBox.height * 100}%` },
        right: { left: `${(cropBox.x + cropBox.width) * 100}%`, top: `${cropBox.y * 100}%`, width: `${(1 - cropBox.x - cropBox.width) * 100}%`, height: `${cropBox.height * 100}%` },
      }
    : null

  return (
    <VideoJsProvider>
      <div className="flex h-full flex-col bg-black">
        <div
          className={
            fit === 'original'
              ? 'relative min-h-0 flex-1 overflow-auto'
              : 'relative flex min-h-0 flex-1 items-center justify-center overflow-hidden'
          }
          style={fit === 'original' ? { position: 'relative' } : undefined}
        >
          <Video
            ref={videoRef}
            src={contentUrl(fileId)}
            controls
            playsInline
            muted={effectiveMuted}
            preload="metadata"
            tabIndex={0}
            onPointerDown={handleActivate}
            className={
              fit === 'original'
                ? 'block h-auto w-auto max-w-none'
                : 'max-h-full max-w-full'
            }
            style={
              fit === 'cover'
                ? { objectFit: 'cover', width: '100%', height: '100%' }
                : fit === 'original'
                  ? { width: 'auto', height: 'auto' }
                  : undefined
            }
            onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
            onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
            onRateChange={(e) => !readonly && onRateChange(e.currentTarget.playbackRate)}
            onVolumeChange={(e) => !readonly && onMutedChange(e.currentTarget.muted)}
          />
          {overlay && (
            <div className="pointer-events-none absolute inset-0">
              {Object.entries(overlay).map(([k, style]) => (
                <div key={k} className="absolute bg-black/70" style={style as React.CSSProperties} />
              ))}
              <div
                className="absolute border-2 border-dashed border-white/70"
                style={{
                  left: `${cropBox.x * 100}%`, top: `${cropBox.y * 100}%`,
                  width: `${cropBox.width * 100}%`, height: `${cropBox.height * 100}%`,
                }}
              />
            </div>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 border-t border-white/10 bg-neutral-900 px-3 py-2 text-xs text-neutral-200">
          <span className="max-w-40 truncate" title={name}>{name}</span>
          {/* 显示方式切换：保持缩放 → 铺满 → 原始尺寸 */}
          <Button
            variant="ghost"
            size="sm"
            className="text-neutral-200 hover:bg-white/10 hover:text-white"
            onClick={cycleFit}
            title="切换显示方式（保持缩放 / 铺满 / 原始尺寸）"
          >
            {fit === 'cover' ? (
              <Maximize className="size-4" />
            ) : fit === 'original' ? (
              <Scan className="size-4" />
            ) : (
              <Minimize2 className="size-4" />
            )}
            {fit === 'cover' ? '铺满' : fit === 'original' ? '原始' : '缩放'}
          </Button>
          <Button variant="ghost" size="sm" className="text-neutral-200 hover:bg-white/10 hover:text-white" onClick={() => onMutedChange(!effectiveMuted)} disabled={readonly}>
            {effectiveMuted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
            {effectiveMuted ? '已静音' : '有声'}
          </Button>
          <div className="flex items-center gap-1">
            <span className="text-neutral-400">倍速</span>
            <select value={effectiveRate} disabled={readonly} onChange={(e) => onRateChange(Number(e.target.value))} className="h-7 rounded border border-white/20 bg-neutral-800 px-1.5 text-xs text-neutral-100 disabled:opacity-60">
              {!RATES.includes(effectiveRate) && <option value={effectiveRate}>{effectiveRate}×</option>}
              {RATES.map((r) => <option key={r} value={r}>{r}×</option>)}
            </select>
          </div>
          {!readonly && (
            <span className="text-neutral-500" title="C 加速 / Z 减速 / X 原速；[ 循环开始 / ] 循环结尾（再按取消）">
              快捷键 C/Z/X · [/]
            </span>
          )}

          {!readonly && onCreateCopy ? (
            <>
              <span className="text-neutral-400">{formatTime(current)} / {formatTime(duration)}</span>
              <Button variant="ghost" size="sm" className="text-neutral-200 hover:bg-white/10" onClick={setA} title="设为 A 点">A={formatTime(ab.a)}</Button>
              <Button variant="ghost" size="sm" className="text-neutral-200 hover:bg-white/10" onClick={setB} title="设为 B 点">B={formatTime(ab.b)}</Button>
              <Button
                variant={ab.enabled ? 'default' : 'ghost'}
                size="sm"
                onClick={() => setAb((v) => ({ ...v, enabled: !v.enabled }))}
                disabled={ab.b <= ab.a}
                title="AB 循环开关"
              >
                <Repeat className="size-4" /> {ab.enabled ? '循环开' : '循环关'}
              </Button>
              <Button size="sm" onClick={save}><Copy className="size-4" /> 保存为副本</Button>
            </>
          ) : (
            <span className="text-neutral-400">
              视频编辑副本{effectiveAb?.enabled ? ` · AB ${formatTime(effectiveAb.a)}–${formatTime(effectiveAb.b)}` : ''}
            </span>
          )}
        </div>
      </div>
    </VideoJsProvider>
  )
}
