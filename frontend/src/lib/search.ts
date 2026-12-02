import { z } from 'zod'

// P5：列表筛选 / 排序全部进 URL，刷新可恢复；path 为目录树当前相对路径。
export const librarySearchSchema = z.object({
  type: z.string().catch('all'),
  q: z.string().catch(''),
  fav: z.enum(['0', '1']).catch('0'),
  tag: z.string().catch(''),
  sort: z.enum(['name', 'size', 'mtime', 'created_at', 'updated_at']).catch('name'),
  order: z.enum(['asc', 'desc']).catch('asc'),
  path: z.string().catch(''),
})

export type LibrarySearch = z.infer<typeof librarySearchSchema>

export const defaultLibrarySearch: LibrarySearch = {
  type: 'all', q: '', fav: '0', tag: '', sort: 'name', order: 'asc', path: '',
}

// P5：阅读位置 / 繁简 / 倍速 / 静音 / 选中副本 / 图片编辑态进 URL。
export const readerSearchSchema = z.object({
  p: z.coerce.number().int().min(0).catch(0),
  simplify: z.enum(['0', '1', 'auto']).catch('auto'),
  rate: z.coerce.number().min(0.25).max(4).catch(1),
  muted: z.enum(['0', '1']).catch('1'),
  copyId: z.string().catch(''),
  edit: z.enum(['0', '1']).catch('0'),
  // 来源页面：返回箭头据此决定回跳目标（目前支持来自收藏中心）。
  from: z.enum(['organize', 'library', 'split']).catch('library'),
})

export type ReaderSearch = z.infer<typeof readerSearchSchema>

export const defaultReaderSearch: ReaderSearch = {
  p: 0, simplify: 'auto', rate: 1, muted: '1', copyId: '', edit: '0', from: 'library',
}

// 索引 / RAG 页：搜索词 + 目标库。
export const indexSearchSchema = z.object({
  q: z.string().catch(''),
  library_id: z.string().catch(''),
})
export type IndexSearch = z.infer<typeof indexSearchSchema>
export const defaultIndexSearch: IndexSearch = { q: '', library_id: '' }
