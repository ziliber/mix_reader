import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  collectionsApi,
  configApi,
  orgApi,
  tagsApi,
  type Config,
  type TagTarget,
} from '@/lib/api'

// ---------- Tags ----------
export function useTags() {
  return useQuery({ queryKey: ['tags'], queryFn: tagsApi.list })
}

export function useCreateTag() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: { name: string; color?: string }) => tagsApi.create(data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tags'] }),
  })
}

export function useDeleteTag() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => tagsApi.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tags'] }),
  })
}

export function useAttachTag() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ tagId, target }: { tagId: string; target: TagTarget }) =>
      tagsApi.attach(tagId, target),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tags'] })
      qc.invalidateQueries({ queryKey: ['files'] })
      qc.invalidateQueries({ queryKey: ['copies'] })
    },
  })
}

export function useDetachTag() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ tagId, target }: { tagId: string; target: TagTarget }) =>
      tagsApi.detach(tagId, target),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tags'] })
      qc.invalidateQueries({ queryKey: ['files'] })
    },
  })
}

// ---------- Collections ----------
export function useCollections() {
  return useQuery({ queryKey: ['collections'], queryFn: collectionsApi.list })
}

export function useCreateCollection() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: { name: string; description?: string }) => collectionsApi.create(data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['collections'] }),
  })
}

export function useDeleteCollection() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => collectionsApi.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['collections'] }),
  })
}

export function useCollectionItems(id: string) {
  return useQuery({
    queryKey: ['collections', id, 'items'],
    queryFn: () => collectionsApi.items(id),
    enabled: !!id,
  })
}

export function useAddCollectionItem() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, target }: { id: string; target: TagTarget & { position?: number } }) =>
      collectionsApi.addItem(id, target),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['collections'] }),
  })
}

export function useRemoveCollectionItem() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, target }: { id: string; target: TagTarget }) =>
      collectionsApi.removeItem(id, target),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['collections'] }),
  })
}

// ---------- Favorites / History ----------
export function useFavorites() {
  return useQuery({ queryKey: ['favorites'], queryFn: orgApi.favorites })
}

export function useCreateFavorite() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: TagTarget & { note?: string | null }) => orgApi.createFavorite(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['favorites'] })
      qc.invalidateQueries({ queryKey: ['files'] })
      qc.invalidateQueries({ queryKey: ['copies'] })
    },
  })
}

export function useUpdateFavorite() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ target, note }: { target: TagTarget; note?: string | null }) =>
      orgApi.updateFavorite(target.target_type, target.target_id, { note }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['favorites'] })
      qc.invalidateQueries({ queryKey: ['files'] })
      qc.invalidateQueries({ queryKey: ['copies'] })
    },
  })
}

export function useRemoveFavorite() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (target: TagTarget) => orgApi.removeFavorite(target.target_type, target.target_id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['favorites'] })
      qc.invalidateQueries({ queryKey: ['files'] })
      qc.invalidateQueries({ queryKey: ['copies'] })
    },
  })
}

export function useHistory() {
  return useQuery({ queryKey: ['history'], queryFn: orgApi.history })
}

export function useAddHistory() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (item: TagTarget & { position?: Record<string, unknown> }) =>
      orgApi.addHistory(item),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ['history'] }),
  })
}

export function useClearHistory() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => orgApi.clearHistory(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['history'] }),
  })
}

// ---------- Config ----------
export function useConfig() {
  return useQuery({ queryKey: ['config'], queryFn: orgApi.config })
}

export function useUpdateConfig() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: Partial<Config>) => configApi.update(data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['config'] }),
  })
}