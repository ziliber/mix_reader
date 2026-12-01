import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { convertApi } from '@/lib/api'

export function useDetectFfmpeg() {
  return useQuery({ queryKey: ['convert', 'ffmpeg'], queryFn: convertApi.detectFfmpeg })
}

export function usePresets(media?: string) {
  return useQuery({
    queryKey: ['convert', 'presets', media ?? 'all'],
    queryFn: () => convertApi.presets(media),
  })
}

export function useFormats() {
  return useQuery({ queryKey: ['convert', 'formats'], queryFn: convertApi.formats })
}

export function useCreateConvert() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ fileId, preset, toExt }: { fileId: string; preset?: string; toExt?: string }) =>
      convertApi.create(fileId, preset, toExt),
    onSuccess: () => {
      // 转换任务创建后刷新任务中心列表
      qc.invalidateQueries({ queryKey: ['tasks'] })
    },
  })
}