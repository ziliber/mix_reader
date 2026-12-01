import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
}

export const MEDIA_LABELS: Record<string, string> = {
  novel: '小说',
  image: '图片',
  animation: '动图',
  video: '视频',
  other: '其他',
}

export const MEDIA_TABS = [
  { value: 'all', label: '全部' },
  { value: 'novel', label: '小说' },
  { value: 'image', label: '图片' },
  { value: 'animation', label: '动图' },
  { value: 'video', label: '视频' },
] as const
