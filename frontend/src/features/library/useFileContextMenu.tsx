import * as React from 'react'
import { useNavigate } from '@tanstack/react-router'
import {
  Bookmark, BookmarkCheck, Copy, ExternalLink, FileOutput, FileText,
  Languages, Pencil, Scissors, Star, Trash2,
} from 'lucide-react'

import { useContextMenu, type ContextMenuItem } from '@/components/ui/context-menu'
import { useUpdateFile } from '@/features/library/queries'
import type { FileItem } from '@/lib/api'
import { defaultReaderSearch } from '@/lib/search'

interface Options {
  onDescribe?: (f: FileItem) => void
  onRename?: (f: FileItem) => void
  onDelete?: (f: FileItem) => void
  onTag?: (f: FileItem) => void
  onCollect?: (f: FileItem) => void
  onConvert?: (f: FileItem) => void
}

/** 统一封装文件列表/阅读器的右键命令。占位项在后续里程碑接入真实能力。 */
export function useFileContextMenu(opts: Options = {}) {
  const { open } = useContextMenu()
  const navigate = useNavigate()
  const update = useUpdateFile()

  return React.useCallback(
    (e: React.MouseEvent, f: FileItem) => {
      const items: ContextMenuItem[] = [
        {
          label: '打开',
          icon: <ExternalLink className="size-4" />,
          onSelect: () =>
            void navigate({
              to: '/reader/$fileId',
              params: { fileId: f.id },
              search: defaultReaderSearch,
            }),
        },
        { label: '', separator: true },
        {
          label: f.favorite ? '取消收藏' : '收藏',
          icon: f.favorite ? <BookmarkCheck className="size-4" /> : <Bookmark className="size-4" />,
          onSelect: () => update.mutate({ id: f.id, data: { favorite: !f.favorite } }),
        },
        {
          label: '打标签',
          icon: <Star className="size-4" />,
          onSelect: () => opts.onTag?.(f),
        },
        {
          label: '加入收藏集合',
          icon: <Bookmark className="size-4" />,
          onSelect: () => opts.onCollect?.(f),
        },
        { label: '', separator: true },
        {
          label: '写描述 / 剧情大纲',
          icon: <FileText className="size-4" />,
          onSelect: () => opts.onDescribe?.(f),
        },
        {
          label: '重命名',
          icon: <Pencil className="size-4" />,
          onSelect: () => opts.onRename?.(f),
        },
        ...(f.media_type === 'novel'
          ? [
              {
                label: f.simplify ? '关闭繁转简' : '开启繁转简（记住）',
                icon: <Languages className="size-4" />,
                onSelect: () =>
                  update.mutate({ id: f.id, data: { simplify: !f.simplify } }),
              } as ContextMenuItem,
            ]
          : []),
        ...(f.media_type !== 'animation'
          ? [
              {
                label: '建立副本 / 管理副本…',
                icon: <Copy className="size-4" />,
                onSelect: () =>
                  void navigate({
                    to: '/reader/$fileId',
                    params: { fileId: f.id },
                    search: defaultReaderSearch,
                  }),
              } as ContextMenuItem,
            ]
          : []),
        ...(f.media_type === 'image'
          ? [
              {
                label: '编辑图片（裁剪 / 缩放）',
                icon: <Scissors className="size-4" />,
                onSelect: () =>
                  void navigate({
                    to: '/reader/$fileId',
                    params: { fileId: f.id },
                    search: { ...defaultReaderSearch, edit: '1' },
                  }),
              } as ContextMenuItem,
            ]
          : []),
        ...(['video', 'image', 'novel'].includes(f.media_type)
          ? [
              {
                label: '格式转换…',
                icon: <FileOutput className="size-4" />,
                onSelect: () => opts.onConvert?.(f),
              } as ContextMenuItem,
            ]
          : []),
        {
          label: '复制内容直链',
          icon: <Scissors className="size-4" />,
          onSelect: () => {
            const url = `${window.location.origin}/api/files/${f.id}/content`
            void navigator.clipboard?.writeText(url)
          },
        },
        { label: '', separator: true },
        {
          label: '删除',
          icon: <Trash2 className="size-4" />,
          danger: true,
          onSelect: () => opts.onDelete?.(f),
        },
      ]
      open(e, items)
    },
    [open, navigate, update, opts],
  )
}
