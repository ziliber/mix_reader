import { useQuery } from '@tanstack/react-query'

import { health } from '@/lib/api'

export function HomePage() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['health'],
    queryFn: health,
    retry: false,
  })

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-gray-50 p-8 text-gray-900 dark:bg-gray-950 dark:text-gray-100">
      <h1 className="text-3xl font-bold">Mix Reader</h1>
      <p className="text-gray-600 dark:text-gray-400">综合阅读器 · M0 骨架</p>
      <div className="rounded-lg border border-gray-200 bg-white px-6 py-4 text-sm shadow-sm dark:border-gray-800 dark:bg-gray-900">
        {isLoading && <span>连接后端中…</span>}
        {isError && <span>后端不可用（请先启动 uvicorn）</span>}
        {data && (
          <span>
            后端状态：{data.status}（{data.app} v{data.version}）
          </span>
        )}
      </div>
    </div>
  )
}
