import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  filesApi,
  librariesApi,
  type FileQuery,
  type FileUpdate,
  type LibraryIn,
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

export function useCreateLibrary() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: LibraryIn) => librariesApi.create(data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['libraries'] }),
  })
}

export function useSyncLibrary() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => librariesApi.sync(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['libraries'] })
      qc.invalidateQueries({ queryKey: ['files'] })
    },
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

export function useNovelText(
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
