import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  aiApi,
  type AIConfigIn,
  type IndexConfigItem,
} from '@/lib/api'

// ---------- 模型配置 ----------
export function useAIConfigs() {
  return useQuery({ queryKey: ['ai', 'configs'], queryFn: aiApi.configs })
}

export function useCreateAIConfig() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: AIConfigIn) => aiApi.createConfig(data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ai', 'configs'] }),
  })
}

export function useUpdateAIConfig() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<AIConfigIn & { api_key?: string }> }) =>
      aiApi.updateConfig(id, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ai', 'configs'] }),
  })
}

export function useRemoveAIConfig() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => aiApi.removeConfig(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ai', 'configs'] }),
  })
}

// ---------- 提示词 ----------
export function usePrompts() {
  return useQuery({ queryKey: ['ai', 'prompts'], queryFn: aiApi.prompts })
}

export function useUpdatePrompt() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ key, data }: { key: string; data: { content?: string; description?: string } }) =>
      aiApi.updatePrompt(key, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ai', 'prompts'] }),
  })
}

// ---------- 索引配置 ----------
export function useIndexConfig(libraryId: string) {
  return useQuery({
    queryKey: ['ai', 'index-config', libraryId],
    queryFn: () => aiApi.indexConfig(libraryId),
    enabled: !!libraryId,
  })
}

export function useCreateIndexConfig() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: Parameters<typeof aiApi.createIndexConfig>[0]) => aiApi.createIndexConfig(data),
    onSuccess: (_data, vars) =>
      qc.invalidateQueries({ queryKey: ['ai', 'index-config', vars.library_id] }),
  })
}

export function useUpdateIndexConfig() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<IndexConfigItem> }) =>
      aiApi.updateIndexConfig(id, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ai', 'index-config'] }),
  })
}

export function useBuildIndex() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (libraryId: string) => aiApi.buildIndex(libraryId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tasks'] })
      qc.invalidateQueries({ queryKey: ['ai', 'index-config'] })
    },
  })
}

// ---------- 检索 / 问答 ----------
export function useSearch(libraryId: string) {
  return useMutation({
    mutationFn: ({ q, topK }: { q: string; topK?: number }) => aiApi.search(libraryId, q, topK),
  })
}

export function useAsk() {
  return useMutation({
    mutationFn: (data: Parameters<typeof aiApi.ask>[1] & { fileId: string }) =>
      aiApi.ask(data.fileId, {
        question: data.question,
        selection: data.selection,
        chat_config_id: data.chat_config_id,
      }),
  })
}

// ---------- 批量增强 ----------
export function useEnhance() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: { libraryId: string; kind: string; file_ids?: string[]; config_id?: string }) =>
      aiApi.enhance(data.libraryId, { kind: data.kind, file_ids: data.file_ids, config_id: data.config_id }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tasks'] }),
  })
}