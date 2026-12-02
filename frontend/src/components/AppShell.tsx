import * as React from 'react'
import { Link, Outlet, useRouterState } from '@tanstack/react-router'
import { Columns3, Bookmark, BookOpen, Bot, BrainCircuit, FileSearch, HelpCircle, Library, ListChecks, LogOut, Menu, Moon, Settings, Star, Sun, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { ContextMenuProvider } from '@/components/ui/context-menu'
import { LoginDialog } from '@/features/auth/LoginDialog'
import { useIsNarrow } from '@/hooks/useMediaQuery'
import { applyTheme, useUIStore } from '@/stores/ui'
import { clearBasicAuth, requireLogin, useAuthState } from '@/lib/auth'
import { defaultIndexSearch } from '@/lib/search'
import { cn } from '@/lib/utils'

export function AppShell() {
  const { sidebarOpen, toggleSidebar, setSidebar, theme, setTheme } = useUIStore()
  const { authed } = useAuthState()
  const narrow = useIsNarrow()
  const pathname = useRouterState({ select: (s) => s.location.pathname })

  React.useEffect(() => applyTheme(theme), [theme])
  React.useEffect(() => {
    if (narrow) setSidebar(false)
  }, [narrow, setSidebar])
  // 路由切换后移动端自动收起菜单
  React.useEffect(() => {
    if (narrow) setSidebar(false)
  }, [pathname, narrow, setSidebar])

  const nextTheme = theme === 'dark' ? 'light' : 'dark'

  return (
    <ContextMenuProvider>
      <div className="flex h-full flex-col bg-background text-foreground">
        {/* 顶部栏：简洁，菜单可隐藏 */}
        <header className="flex h-12 shrink-0 items-center gap-2 border-b px-3">
          <Button variant="ghost" size="icon" onClick={toggleSidebar} aria-label="切换菜单">
            {sidebarOpen ? <X className="size-4" /> : <Menu className="size-4" />}
          </Button>
          <Link to="/" className="flex items-center gap-2 font-semibold">
            <BookOpen className="size-4" />
            <span className="hidden sm:inline">Mix Reader</span>
          </Link>
          <span className="ml-auto text-xs text-muted-foreground">综合阅读器</span>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setTheme(nextTheme)}
            aria-label="切换主题"
          >
            {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </Button>
          {authed ? (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => {
                clearBasicAuth()
                window.location.reload()
              }}
              aria-label="退出登录"
              title="退出登录"
            >
              <LogOut className="size-4" />
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={() => requireLogin()}
              title="登录"
            >
              登录
            </Button>
          )}
        </header>

        <div className="flex min-h-0 flex-1">
          {/* 侧栏：可隐藏；窄屏覆盖显示 */}
          <aside
            className={cn(
              'shrink-0 border-r bg-card transition-all duration-200',
              narrow ? 'absolute inset-y-12 left-0 z-30 w-56 shadow-lg' : 'w-52',
              sidebarOpen ? 'block' : 'hidden',
            )}
          >
            <nav className="flex flex-col gap-1 p-3 text-sm">
              <Link
                to="/"
                className="flex items-center gap-2 rounded-md px-3 py-2 hover:bg-accent"
                onClick={() => narrow && setSidebar(false)}
              >
                <Library className="size-4" /> 阅读库
              </Link>
              <Link
                to="/split"
                className="flex items-center gap-2 rounded-md px-3 py-2 hover:bg-accent"
                onClick={() => narrow && setSidebar(false)}
              >
                <Columns3 className="size-4" /> 分屏
              </Link>
              <Link
                to="/organize"
                className="flex items-center gap-2 rounded-md px-3 py-2 hover:bg-accent"
                onClick={() => narrow && setSidebar(false)}
              >
                <Star className="size-4" /> 收藏中心
              </Link>
              <Link
                to="/collections"
                className="flex items-center gap-2 rounded-md px-3 py-2 hover:bg-accent"
                onClick={() => narrow && setSidebar(false)}
              >
                <Bookmark className="size-4" /> 收藏集合
              </Link>
              <Link
                to="/tasks"
                className="flex items-center gap-2 rounded-md px-3 py-2 hover:bg-accent"
                onClick={() => narrow && setSidebar(false)}
              >
                <ListChecks className="size-4" /> 任务中心
              </Link>
              <Link
                to="/index"
                search={defaultIndexSearch}
                className="flex items-center gap-2 rounded-md px-3 py-2 hover:bg-accent"
                onClick={() => narrow && setSidebar(false)}
              >
                <FileSearch className="size-4" /> 索引
              </Link>
              <Link
                to="/rag"
                search={defaultIndexSearch}
                className="flex items-center gap-2 rounded-md px-3 py-2 hover:bg-accent"
                onClick={() => narrow && setSidebar(false)}
              >
                <BrainCircuit className="size-4" /> RAG
              </Link>
              <Link
                to="/ai"
                className="flex items-center gap-2 rounded-md px-3 py-2 hover:bg-accent"
                onClick={() => narrow && setSidebar(false)}
              >
                <Bot className="size-4" /> AI 配置
              </Link>
              <Link
                to="/help"
                className="flex items-center gap-2 rounded-md px-3 py-2 hover:bg-accent"
              >
                <HelpCircle className="size-4" /> 帮助 / 模型助手
              </Link>
              <Link
                to="/settings"
                className="flex items-center gap-2 rounded-md px-3 py-2 hover:bg-accent"
              >
                <Settings className="size-4" /> 设置
              </Link>
            </nav>
          </aside>
          {narrow && sidebarOpen && (
            <div
              className="fixed inset-0 top-12 z-20 bg-black/40"
              onClick={() => setSidebar(false)}
            />
          )}

          <main className="min-w-0 flex-1 overflow-hidden">
            <Outlet />
          </main>
        </div>

        <LoginDialog />
      </div>
    </ContextMenuProvider>
  )
}
