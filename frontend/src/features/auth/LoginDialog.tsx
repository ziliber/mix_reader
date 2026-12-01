import * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { KeyRound, Loader2, Lock, User } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  clearBasicAuth,
  dismissLogin,
  setBasicUserPassword,
  useAuthState,
} from '@/lib/auth'

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api'

/** 单用户登录框：Basic Auth。个人使用，无注册/找回。 */
export function LoginDialog() {
  const { loginOpen } = useAuthState()
  const qc = useQueryClient()
  const [username, setUsername] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  if (!loginOpen) return null

  const doLogin = async () => {
    if (!username || !password) {
      setError('请输入用户名和密码')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const token = btoa(unescape(encodeURIComponent(`${username}:${password}`)))
      // 用原生 fetch 验证凭证（避免 apiFetch 401 触发再次弹框）
      const resp = await fetch(`${BASE_URL}/libraries`, {
        headers: { Authorization: `Basic ${token}` },
      })
      if (resp.ok) {
        setBasicUserPassword(username, password)
        dismissLogin()
        // 清除全部数据缓存，重新拉取
        void qc.invalidateQueries()
        setPassword('')
      } else {
        setError('用户名或密码错误')
      }
    } catch {
      setError('无法连接服务器')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onClose={() => {
        dismissLogin()
        clearBasicAuth()
      }}
      title="登录"
    >
      <div className="space-y-3">
        <p className="text-xs text-muted-foreground">
          本项目为单用户部署，请输入配置文件中设置的用户名与密码。
        </p>
        <div className="flex items-center gap-2">
          <User className="size-4 text-muted-foreground" />
          <Input
            autoFocus
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="用户名"
            className="flex-1"
            onKeyDown={(e) => e.key === 'Enter' && void doLogin()}
          />
        </div>
        <div className="flex items-center gap-2">
          <Lock className="size-4 text-muted-foreground" />
          <Input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="密码"
            className="flex-1"
            onKeyDown={(e) => e.key === 'Enter' && void doLogin()}
          />
        </div>
        {error && <p className="text-xs text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => { dismissLogin(); clearBasicAuth() }}>
            取消
          </Button>
          <Button onClick={() => void doLogin()} disabled={busy}>
            {busy ? (
              <>
                <Loader2 className="size-4 animate-spin" /> 登录中…
              </>
            ) : (
              <>
                <KeyRound className="size-4" /> 登录
              </>
            )}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}