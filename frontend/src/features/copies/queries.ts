import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { copiesApi, type CopyIn, type CopyQuery, type CopyUpdate } from '@/lib/api'

function invalidateAll(qc: ReturnType<typeof useQueryClient>, rootFileId?: string) {
  qc.invalidateQueries({ queryKey: ['copies'] })
  qc.invalidateQueries({ queryKey: ['files'] })
  if (rootFileId) qc.invalidateQueries({ queryKey: ['files', 'detail', rootFileId] })
}

/** 某文件的全部后代副本（用于阅读器侧栏与下标）。 */
export function useRootCopies(rootFileId: string | undefined) {
  return useQuery({
    queryKey: ['copies', 'root', rootFileId],
    queryFn: () => copiesApi.list({ root_file_id: rootFileId!, limit: 500 }),
    enabled: !!rootFileId,
  })
}

export function useCopies(query: CopyQuery) {
  return useQuery({
    queryKey: ['copies', 'list', query],
    queryFn: () => copiesApi.list(query),
  })
}

/** 打开副本时的渲染上下文：链合并参数 + 根文件。 */
export function useCopyDetail(copyId: string | undefined) {
  return useQuery({
    queryKey: ['copies', 'detail', copyId],
    queryFn: () => copiesApi.render(copyId!),
    enabled: !!copyId,
  })
}

export function useCreateCopy() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: CopyIn) => copiesApi.create(data),
    onSuccess: (detail) => invalidateAll(qc, detail.root_file?.id),
  })
}

export function useUpdateCopy() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: CopyUpdate }) =>
      copiesApi.update(id, data),
    onSuccess: (detail) => invalidateAll(qc, detail.root_file?.id),
  })
}

export function useDeleteCopy() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => copiesApi.remove(id),
    onSuccess: () => invalidateAll(qc),
  })
}
