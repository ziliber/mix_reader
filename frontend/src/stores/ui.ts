import { create } from 'zustand'

const SIDEBAR_KEY = 'mix-reader:sidebar-open'

/** 读取本地记住的菜单折叠状态（展开=true），优先用户上次的选择。 */
function readSidebarOpen(): boolean {
  try {
    const v = window.localStorage.getItem(SIDEBAR_KEY)
    return v !== null ? v === 'true' : true
  } catch {
    return true
  }
}

interface UIState {
  sidebarOpen: boolean
  toggleSidebar: () => void
  setSidebar: (v: boolean) => void
  theme: 'light' | 'dark' | 'system'
  setTheme: (t: 'light' | 'dark' | 'system') => void
}

export const useUIStore = create<UIState>((set) => ({
  // 菜单可隐藏：记住用户上次的折叠状态，跨刷新保留，不被路由切换重置。
  sidebarOpen: readSidebarOpen(),
  toggleSidebar: () =>
    set((s) => {
      const sidebarOpen = !s.sidebarOpen
      try {
        window.localStorage.setItem(SIDEBAR_KEY, String(sidebarOpen))
      } catch {
        /* ignore */
      }
      return { sidebarOpen }
    }),
  setSidebar: (v) => {
    try {
      window.localStorage.setItem(SIDEBAR_KEY, String(v))
    } catch {
      /* ignore */
    }
    set({ sidebarOpen: v })
  },
  theme: 'system',
  setTheme: (t) => set({ theme: t }),
}))

/** 应用主题到 <html>，跟随系统或用户选择。 */
export function applyTheme(theme: 'light' | 'dark' | 'system') {
  const dark =
    theme === 'dark' ||
    (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
}
