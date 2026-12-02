import * as React from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Database, Loader2, Search } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { LibraryPicker } from '@/features/ai/LibraryPicker'
import { useSyncLibrary } from '@/features/library/queries'
import { filesApi, type FileItem } from '@/lib/api'
import { defaultReaderSearch } from '@/lib/search'

/** 「索引」页：对文件名建立索引（扫描目录，登记文件名/路径），并按文件名搜索。 */
export function IndexPage() {
  const search = useSearch({ from: '/index' })
  const navigate = useNavigate()
  const q = typeof search?.q === 'string' ? search.q : ''
  const libFromUrl = typeof search?.library_id === 'string' ? search.library_id : ''
  const [libId, setLibId] = React.useState(libFromUrl)
  const [input, setInput] = React.useState(q)
  const sync = useSyncLibrary()

  const { data, isFetching } = useQuery({
    queryKey: ['index', 'files', libId, q],
    queryFn: () =>
      filesApi.list({ library_id: libId, keyword: q || undefined, limit: 200 }),
    enabled: !!libId && !!q,
  })

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const keyword = input.trim()
    void navigate({ to: '/index', search: { q: keyword, library_id: libId } })
  }

  const open = (f: FileItem) =>
    void navigate({
      to: '/reader/$fileId',
      params: { fileId: f.id },
      search: defaultReaderSearch,
    })

  const files = data?.items ?? []

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6">
      <div className="mx-auto max-w-4xl space-y-4">
        <div>
          <h1 className="text-xl font-bold">文件名校索引</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            扫描阅读库目录，把文件名登记为索引；之后可按文件名搜索。目录实时浏览不依赖此索引。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-md border p-3">
          <LibraryPicker value={libId} onChange={setLibId} />
          <Button
            variant="outline"
            size="sm"
            onClick={() => libId && sync.mutate(libId)}
            disabled={!libId || sync.isPending}
            title="扫描整个库，把文件名写进索引（用来搜文件名）"
          >
            <Database className="size-4" />
            {sync.isPending ? '正在索引…' : '建立文件名索引'}
          </Button>
        </div>

        <form onSubmit={submit} className="flex items-center gap-2">
          <div className="relative min-w-40 flex-1">
            <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="按文件名/路径搜索…"
              className="pl-8 pr-20"
            />
            {isFetching && <Loader2 className="absolute right-2.5 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
          </div>
          <Button type="submit" disabled={!input.trim() || !libId}>搜索</Button>
        </form>

        {q && (
          <div className="space-y-px">
            <p className="text-xs text-muted-foreground">{isFetching ? '搜索中…' : `找到 ${data?.total ?? 0} 个匹配「${q}」的文件`}</p>
            {!isFetching && files.length === 0 && (
              <p className="py-6 text-center text-sm text-muted-foreground">没有匹配的文件。可先点击「建立文件名索引」。</p>
            )}
            {files.map((f) => (
              <div
                key={f.id}
                className="cursor-pointer rounded-md px-2 py-1.5 hover:bg-accent"
                onClick={() => open(f)}
              >
                <p className="truncate text-sm font-medium">{f.name}</p>
                <p className="truncate text-xs text-muted-foreground">{f.path}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}