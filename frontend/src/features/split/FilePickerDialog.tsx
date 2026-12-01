/** 分屏选择文件对话框：选阅读库 + 选文件。 */
import * as React from 'react'
import { FileText, FolderOpen, Loader2 } from 'lucide-react'

import { Dialog } from '@/components/ui/dialog'
import { useLibraries, useFiles } from '@/features/library/queries'
import { MEDIA_LABELS } from '@/lib/utils'

interface Props {
  open: boolean
  onClose: () => void
  onPick: (fileId: string) => void
}

export function FilePickerDialog({ open, onClose, onPick }: Props) {
  const [selectLib, setSelectLib] = React.useState('')
  const { data: libraries } = useLibraries()
  const { data: files, isLoading } = useFiles(
    selectLib ? { library_id: selectLib, limit: 1000 } : {},
  )

  const firstLib = libraries?.[0]
  React.useEffect(() => {
    if (!selectLib && firstLib) setSelectLib(firstLib.id)
  }, [selectLib, firstLib])

  return (
    <Dialog open={open} onClose={onClose} title="选择要展示的文件">
      <div className="space-y-2">
        <select
          value={selectLib}
          onChange={(e) => setSelectLib(e.target.value)}
          className="h-8 w-full rounded-md border border-input bg-background px-2 text-sm"
          aria-label="阅读库"
        >
          {(libraries ?? []).map((l) => (
            <option key={l.id} value={l.id}>{l.name}</option>
          ))}
        </select>
        <div className="max-h-72 overflow-y-auto">
          {isLoading ? (
            <div className="flex h-20 items-center justify-center text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
            </div>
          ) : (files?.items ?? []).length === 0 ? (
            <p className="p-3 text-center text-xs text-muted-foreground">
              <FolderOpen className="mx-auto mb-1 size-5" />
              请先同步阅读库以加载文件。
            </p>
          ) : (
            (files?.items ?? []).map((f) => (
              <button
                key={f.id}
                className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent"
                onClick={() => {
                  onPick(f.id)
                  onClose()
                }}
              >
                <FileText className="size-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{f.name}</span>
                <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                  {MEDIA_LABELS[f.media_type] ?? f.media_type}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </Dialog>
  )
}