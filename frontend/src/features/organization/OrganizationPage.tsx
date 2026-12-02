import * as React from 'react'
import { useNavigate } from '@tanstack/react-router'
import { History, PenLine, Star, Trash2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { FavoriteDialog } from '@/features/organization/FavoriteDialog'
import {
  useClearHistory,
  useFavorites,
  useHistory,
  useRemoveFavorite,
} from '@/features/organization/queries'
import type { Favorite, TagTarget } from '@/lib/api'
import { defaultReaderSearch } from '@/lib/search'

export function FavoritesPage() {
  const navigate = useNavigate()
  const { data: favorites } = useFavorites()
  const removeFav = useRemoveFavorite()
  const [editing, setEditing] = React.useState<Favorite | null>(null)

  const openItem = (target_type: 'file' | 'copy', target_id: string) => {
    if (target_type === 'file') {
      void navigate({
        to: '/reader/$fileId',
        params: { fileId: target_id },
        search: { ...defaultReaderSearch, from: 'organize' },
      })
    }
  }

  return (
    <section>
      <h2 className="mb-2 flex items-center gap-2 text-base font-semibold">
        <Star className="size-4 text-amber-400" /> 收藏
      </h2>
      {(favorites ?? []).length === 0 ? (
        <p className="text-sm text-muted-foreground">暂无收藏。可在阅读器或文件右键中收藏。</p>
      ) : (
        <ul className="space-y-1">
          {(favorites ?? []).map((fav) => (
            <li
              key={`${fav.target_type}:${fav.target_id}`}
              className="group flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent"
              onClick={() => openItem(fav.target_type, fav.target_id)}
            >
              <Star className="size-3.5 shrink-0 fill-amber-400 text-amber-400" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate">{fav.title}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {fav.target_type === 'copy' ? '副本' : fav.media_type}
                  </span>
                </div>
                {fav.note && (
                  <p className="truncate text-xs text-muted-foreground">{fav.note}</p>
                )}
              </div>
              <button
                className="rounded p-1 text-muted-foreground opacity-0 hover:text-foreground group-hover:opacity-100"
                onClick={(e) => {
                  e.stopPropagation()
                  setEditing(fav)
                }}
                aria-label="编辑收藏"
                title="编辑收藏"
              >
                <PenLine className="size-3.5" />
              </button>
              <button
                className="rounded p-1 text-muted-foreground opacity-0 hover:text-danger group-hover:opacity-100"
                onClick={(e) => {
                  e.stopPropagation()
                  void removeFav.mutate({ target_type: fav.target_type, target_id: fav.target_id } as TagTarget)
                }}
                aria-label="取消收藏"
                title="取消收藏"
              >
                <Trash2 className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <FavoriteDialog
          open={!!editing}
          onClose={() => setEditing(null)}
          target={{ target_type: editing.target_type, target_id: editing.target_id }}
          title={editing.title}
          existing={editing}
        />
      )}
    </section>
  )
}

function HistorySection() {
  const { data: history } = useHistory()
  const clear = useClearHistory()
  const navigate = useNavigate()

  return (
    <section>
      <div className="mb-2 flex items-center gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <History className="size-4" /> 最近阅读
        </h2>
        <Button
          variant="ghost"
          size="sm"
          className="ml-auto"
          onClick={() => void clear.mutate()}
          disabled={(history ?? []).length === 0}
        >
          <Trash2 className="mr-1 size-3" /> 清空
        </Button>
      </div>
      {(history ?? []).length === 0 ? (
        <p className="text-sm text-muted-foreground">暂无阅读记录。</p>
      ) : (
        <ul className="space-y-1">
          {(history ?? []).map((h) => (
            <li
              key={h.id}
              className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent"
              onClick={() => {
                if (h.target_type === 'file') {
                  void navigate({ to: '/reader/$fileId', params: { fileId: h.target_id }, search: defaultReaderSearch })
                }
              }}
            >
              <History className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{h.title ?? '(已删除)'}</span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {new Date(h.visited_at).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export function OrganizationPage() {
  return (
    <div className="h-full overflow-y-auto p-4 md:p-6">
      <div className="mx-auto max-w-3xl space-y-6">
        <h1 className="text-xl font-bold">收藏中心</h1>
        <FavoritesPage />
        <HistorySection />
      </div>
    </div>
  )
}