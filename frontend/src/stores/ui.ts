import { create } from 'zustand'

interface UIState {
  sidebarOpen: boolean
  toggleSidebar: () => void
  setSidebar: (v: boolean) => void
  theme: 'light' | 'dark' | 'system'
  setTheme: (t: 'light' | 'dark' | 'system') => void
}

export const useUIStore = create<UIState>((set) => ({
  // 菜单可隐藏：默认收起，移动端更清爽。
  sidebarOpen: false,
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  setSidebar: (v) => set({ sidebarOpen: v }),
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
