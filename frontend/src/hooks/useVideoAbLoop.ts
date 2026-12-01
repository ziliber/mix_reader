import * as React from 'react'

export interface AbLoop {
  a: number
  b: number
  enabled: boolean
}

/**
 * video.js 10 无插件系统，AB 循环自实现：
 * 监听 timeupdate，currentTime 越过 B 点即回跳到 A 点。
 * 直接操作原生 HTMLVideoElement，不依赖任何播放器插件。
 */
export function useVideoAbLoop(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  ab: AbLoop | undefined,
) {
  const abRef = React.useRef(ab)
  abRef.current = ab

  React.useEffect(() => {
    const el = videoRef.current
    if (!el) return
    const onTimeUpdate = () => {
      const cfg = abRef.current
      if (!cfg?.enabled || cfg.b <= cfg.a) return
      if (el.currentTime >= cfg.b || el.currentTime < cfg.a) {
        el.currentTime = cfg.a
      }
    }
    el.addEventListener('timeupdate', onTimeUpdate)
    return () => el.removeEventListener('timeupdate', onTimeUpdate)
  }, [videoRef])
}

export function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00'
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}
