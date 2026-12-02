import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  filesApi,
  librariesApi,
  tasksApi,
  type FileQuery,
  type FileUpdate,
  type LibraryIn,
  type TaskItem,
  type TaskStatus,
} from '@/lib/api'

export function useLibraries() {
  return useQuery({ queryKey: ['libraries'], queryFn: librariesApi.list })
}

export function useLibrary(id: string) {
  return useQuery({
    queryKey: ['libraries', id],
    queryFn: () => librariesApi.get(id),
    enabled: !!id,
  })
}

/** 目录树：实时读取文件系统（不依赖全量入库）。path 为库内相对路径。 */
export function useLibraryTree(libraryId: string, path: string) {
  return useQuery({
    queryKey: ['libraries', 'tree', libraryId, path],
    queryFn: () => librariesApi.tree(libraryId, path),
    enabled: !!libraryId,
  })
}

/** 点开文件时按需入库，返回稳定 file_id（供阅读/收藏/副本等使用）。 */
export function useEnsureFile(libraryId: string, currentPath: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (path: string) => librariesApi.ensureFile(libraryId, path),
    onSuccess: () => {
      // 入库后刷新当前目录 tree，让该文件带上 file_id
      qc.invalidateQueries({ queryKey: ['libraries', 'tree', libraryId, currentPath] })
    },
  })
}

export function useCreateLibrary() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: LibraryIn) => librariesApi.create(data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['libraries'] }),
  })
}

export function useDeleteLibrary() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => librariesApi.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['libraries'] }),
  })
}

export function useSyncLibrary() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => librariesApi.sync(id),
    onSuccess: (_data, id) => {
      // 同步是异步任务，立即重新拉取同步状态让进度条出现，并由轮询驱动持续更新
      qc.invalidateQueries({ queryKey: ['files', 'sync-status', id] })
    },
  })
}

/** 任务进行中状态（可被暂停/取消）。 */
export const ACTIVE_TASK_STATUSES: TaskStatus[] = [
  'queued',
  'running',
  'pausing',
  'cancelling',
]

/** 该库最近一次同步任务及其实时状态（轮询驱动，点击「同步」后进度实时更新）。 */
export function useLibrarySyncStatus(libraryId: string) {
  return useQuery({
    queryKey: ['files', 'sync-status', libraryId],
    queryFn: async () => {
      const res = await tasksApi.list({ type: 'scan_library', limit: 50 })
      const items = (res.items ?? []).filter(
        (t) => String(t.payload?.library_id) === libraryId,
      )
      items.sort((a, b) => b.created_at.localeCompare(a.created_at))
      return { latest: items[0] ?? null }
    },
    // 仅在有进行中的同步任务时轮询；无任务则不打扰
    refetchInterval: (query) => {
      const latest = query.state.data?.latest as TaskItem | null | undefined
      if (latest && ACTIVE_TASK_STATUSES.includes(latest.status)) return 1500
      return false
    },
    staleTime: 1000,
  })
}

export function useFiles(query: FileQuery) {
  return useQuery({
    queryKey: ['files', query],
    queryFn: () => filesApi.list({ ...query, limit: query.limit ?? 500 }),
    placeholderData: (prev) => prev,
  })
}

/** 大库分页：每页 100 条，配合虚拟列表滚动到底自动续拉，避免一次性加载卡顿。 */
export function useInfiniteFiles(query: FileQuery) {
  const pageSize = 100
  return useInfiniteQuery({
    queryKey: ['files', 'infinite', query],
    queryFn: ({ pageParam }) =>
      filesApi.list({ ...query, limit: pageSize, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => {
      const loaded = allPages.reduce((n, p) => n + p.items.length, 0)
      return loaded < lastPage.total ? loaded : undefined
    },
  })
}

export function useFile(id: string) {
  return useQuery({
    queryKey: ['files', 'detail', id],
    queryFn: () => filesApi.get(id),
    enabled: !!id,
  })
}

export function useTextContent(
  id: string,
  params: { simplify?: boolean; offset?: number; limit?: number },
) {
  return useQuery({
    queryKey: ['files', 'text', id, params],
    queryFn: () => filesApi.text(id, params),
    enabled: !!id,
    staleTime: 5 * 60 * 1000,
  })
}

export function useUpdateFile() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: FileUpdate }) =>
      filesApi.update(id, data),
    onSuccess: (file) => {
      qc.invalidateQueries({ queryKey: ['files'] })
      qc.invalidateQueries({ queryKey: ['files', 'detail', file.id] })
      qc.invalidateQueries({ queryKey: ['files', 'text', file.id] })
    },
  })
}

export function useDeleteFile() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, physical }: { id: string; physical?: boolean }) =>
      filesApi.remove(id, physical),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['files'] }),
  })
}
