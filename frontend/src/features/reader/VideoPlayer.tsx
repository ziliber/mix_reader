import * as React from 'react'
import { Volume2, VolumeX } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { contentUrl } from '@/lib/api'

const RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3]

interface Props {
  fileId: string
  name: string
  rate: number
  muted: boolean
  onRateChange: (r: number) => void
  onMutedChange: (m: boolean) => void
}

/** 视频：默认静音（用户主动开启）、倍速可调；后端 content 支持 Range，进度可拖动。
 *  AB 循环 / 画面裁剪 / 保存副本 在 M3 接入（video.js 10 + 自实现 hook）。 */
export function VideoPlayer({
  fileId,
  name,
  rate,
  muted,
  onRateChange,
  onMutedChange,
}: Props) {
  const ref = React.useRef<HTMLVideoElement>(null)

  React.useEffect(() => {
    if (ref.current) ref.current.playbackRate = rate
  }, [rate])
  React.useEffect(() => {
    if (ref.current) ref.current.muted = muted
  }, [muted])

  return (
    <div className="flex h-full flex-col bg-black">
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <video
          ref={ref}
          src={contentUrl(fileId)}
          controls
          playsInline
          muted={muted}
          autoPlay={false}
          preload="metadata"
          className="max-h-full max-w-full"
          onRateChange={(e) => onRateChange(e.currentTarget.playbackRate)}
          onVolumeChange={(e) => onMutedChange(e.currentTarget.muted)}
        />
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 border-t border-white/10 bg-neutral-900 px-3 py-2 text-xs text-neutral-200">
        <span className="truncate max-w-48" title={name}>{name}</span>
        <Button
          variant="ghost"
          size="sm"
          className="text-neutral-200 hover:bg-white/10 hover:text-white"
          onClick={() => onMutedChange(!muted)}
        >
          {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
          {muted ? '已静音' : '有声'}
        </Button>
        <div className="flex items-center gap-1">
          <span className="text-neutral-400">倍速</span>
          <select
            value={rate}
            onChange={(e) => onRateChange(Number(e.target.value))}
            className="h-7 rounded border border-white/20 bg-neutral-800 px-1.5 text-xs text-neutral-100"
          >
            {RATES.map((r) => (
              <option key={r} value={r}>{r}×</option>
            ))}
          </select>
        </div>
      </div>
    </div>
  )
}
