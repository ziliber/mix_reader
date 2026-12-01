import * as React from 'react'
import { ArrowUp, Folder, FolderOpen, Loader2, RefreshCw } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { browseApi, type BrowseEntry } from '@/lib/api'

interface Props {
  open: boolean
  onClose: () => void
  protocol: 'local' | 'smb' | 'webdav'
  /** 选择某个目录后回调（通常是把它填入 root_uri）。 */
  onSelect: (path: string) => void
}

export function DirBrowserDialog({ open, onClose, protocol, onSelect }: Props) {
  // 当前浏览目录（local 为绝对路径；smb/webdav 为“root + 相对路径”展示）
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const [items, setItems] = React.useState<BrowseEntry[]>([])
  const [current, setCurrent] = React.useState('')
  const [parent, setParent] = React.useState<string | null>(null)

  // 远程协议凭据（smb/webdav 需要先填）
  const needsCreds = protocol !== 'local'
  const [host, setHost] = React.useState('')
  const [baseUrl, setBaseUrl] = React.useState('')
  const [username, setUsername] = React.useState('')
  const [password, setPassword] = React.useState('')

  const load = React.useCallback(
    async (path: string) => {
      setBusy(true)
      setError('')
      try {
        const res = await browseApi.list({
          protocol,
          root_uri: protocol === 'webdav' ? baseUrl : '',
          path,
          host,
          base_url: protocol === 'webdav' ? baseUrl : '',
          username,
          password,
        })
        setItems(res.items)
        setCurrent(res.current)
        setParent(res.parent)
      } catch (e) {
        setError(e instanceof Error ? e.message : '读取目录失败')
        setItems([])
      } finally {
        setBusy(false)
      }
    },
    [protocol, host, baseUrl, username, password],
  )

  // 打开时按协议初始化浏览起点
  React.useEffect(() => {
    if (!open) return
    setError('')
    // 清空上次结果，保证重新打开时干净
    setItems([])
    setCurrent('')
    // 远程无 root 时不自动请求；local 直接浏览根目录
    if (protocol === 'local') {
      void load('')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, protocol])

  const enter = (entry: BrowseEntry) => {
    if (entry.type !== 'directory') return
    // smb/webdav 的 browse path 是相对路径；local 是绝对路径，直接进入
    void load(entry.path)
  }

  const select = () => {
    if (!current) return
    onSelect(current)
    onClose()
  }

  const runFetch = (path: string) => void load(path)

  return (
    <Dialog open={open} onClose={onClose} title="选择目录" className="max-w-lg">
      <div className="flex flex-col gap-3">
        {protocol === 'local' && (
          <div className="flex items-center gap-2 text-xs">
            <FolderOpen className="size-4 text-muted-foreground" />
            <span className="text-muted-foreground">浏览本机可访问的目录，选中后设为根目录</span>
          </div>
        )}

        {needsCreds && (
          <div className="flex flex-col gap-2">
            {protocol === 'smb' && (
              <label className="flex flex-col gap-1 text-xs">
                主机（SMB）
                <Input
                  value={host}
                  onChange={(e) => setHost(e.target.value)}
                  placeholder="192.168.1.10 或 share-server"
                />
              </label>
            )}
            {protocol === 'webdav' && (
              <label className="flex flex-col gap-1 text-xs">
                WebDAV 基址
                <Input
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  placeholder="https://webdav.example.com/dav/"
                />
              </label>
            )}
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-xs">
                用户名
                <Input value={username} onChange={(e) => setUsername(e.target.value)} />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                密码
                <Input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
            </div>
            {protocol === 'smb' && (
              <Button variant="outline" size="sm" onClick={() => runFetch('')}>
                连接并浏览 /
              </Button>
            )}
            {protocol === 'webdav' && baseUrl && (
              <Button variant="outline" size="sm" onClick={() => runFetch('')}>
                连接并浏览
              </Button>
            )}
          </div>
        )}

        {busy ? (
          <div className="flex h-48 items-center justify-center text-muted-foreground">
            <Loader2 className="size-5 animate-spin" />
          </div>
        ) : error ? (
          <div className="border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
            {error}
          </div>
        ) : current ? (
          <>
            <div className="flex min-h-0 flex-1 flex-col gap-2">
              {/* 路径栏 */}
              <div className="flex items-center gap-1 rounded-md border bg-muted/40 px-2 py-1 text-xs">
                <Folder className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate font-mono" title={current}>
                  {current}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="ml-auto size-6 shrink-0"
                  aria-label="刷新"
                  onClick={() => runFetch(current)}
                >
                  <RefreshCw className="size-3.5" />
                </Button>
              </div>

              {/* 向上 */}
              {parent && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="justify-start text-xs"
                  onClick={() => runFetch(parent)}
                >
                  <ArrowUp className="size-3.5" /> 上一级（{parent}）
                </Button>
              )}

              {/* 目录/文件列表 */}
              <div className="max-h-72 min-h-40 overflow-y-auto rounded-md border">
                <ul className="divide-y">
                  {items.filter((i) => i.type === 'directory').map((entry) => (
                    <li key={entry.path}>
                      <button
                        type="button"
                        className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-accent"
                        onClick={() => enter(entry)}
                      >
                        <FolderOpen className="size-4 text-primary" />
                        <span className="truncate">{entry.name}</span>
                        <span className="ml-auto text-xs text-muted-foreground">目录</span>
                      </button>
                    </li>
                  ))}
                  {items.filter((i) => i.type !== 'directory').slice(0, 50).map((entry) => (
                    <li key={entry.path}>
                      <div className="flex items-center gap-2 px-3 py-1.5 text-sm text-muted-foreground">
                        <span className="size-4" />
                        <span className="truncate">{entry.name}</span>
                        <span className="ml-auto text-xs">
                          {entry.size != null ? Math.round(entry.size / 1024) + ' KB' : ''}
                        </span>
                      </div>
                    </li>
                  ))}
                  {items.length === 0 && (
                    <li className="px-3 py-6 text-center text-xs text-muted-foreground">
                      空目录
                    </li>
                  )}
                </ul>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="ghost" onClick={onClose}>
                取消
              </Button>
              <Button type="button" onClick={select} disabled={!current}>
                选择此目录
              </Button>
            </div>
          </>
        ) : (
          <div className="flex h-40 items-center justify-center text-sm text-muted-foreground">
            {needsCreds ? '填写连接信息后开始浏览' : '正在读取目录…'}
          </div>
        )}
      </div>
    </Dialog>
  )
}