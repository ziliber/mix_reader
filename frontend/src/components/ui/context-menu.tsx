import * as React from 'react'
import { createPortal } from 'react-dom'

import { cn } from '@/lib/utils'

export interface ContextMenuItem {
  label: string
  icon?: React.ReactNode
  onSelect?: () => void
  disabled?: boolean
  danger?: boolean
  separator?: boolean
}

interface MenuState {
  x: number
  y: number
  items: ContextMenuItem[]
}

interface ContextMenuApi {
  open: (e: React.MouseEvent | React.TouchEvent, items: ContextMenuItem[]) => void
  close: () => void
}

const Ctx = React.createContext<ContextMenuApi | null>(null)

/** 覆盖浏览器默认右键菜单：在 Provider 内任意元素上调用 open(e, items)。 */
export function ContextMenuProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<MenuState | null>(null)
  const ref = React.useRef<HTMLDivElement>(null)

  const close = React.useCallback(() => setState(null), [])
  const open = React.useCallback(
    (e: React.MouseEvent | React.TouchEvent, items: ContextMenuItem[]) => {
      e.preventDefault()
      let x: number, y: number
      if ('touches' in e && e.touches.length > 0) {
        x = e.touches[0].clientX
        y = e.touches[0].clientY
      } else if ('clientX' in e) {
        x = e.clientX
        y = e.clientY
      } else {
        return
      }
      // 边界约束，避免菜单溢出视口
      setState({ x: Math.min(x, window.innerWidth - 200), y: Math.min(y, window.innerHeight - 320), items })
    },
    [],
  )

  React.useEffect(() => {
    if (!state) return
    const onDown = (ev: MouseEvent) => {
      if (ref.current && !ref.current.contains(ev.target as Node)) close()
    }
    const onKey = (ev: KeyboardEvent) => ev.key === 'Escape' && close()
    const onScroll = () => close()
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', close)
    }
  }, [state, close])

  const api = React.useMemo(() => ({ open, close }), [open, close])

  return (
    <Ctx.Provider value={api}>
      {children}
      {state &&
        createPortal(
          <div
            ref={ref}
            className="fixed z-50 min-w-48 overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-lg"
            style={{ left: state.x, top: state.y }}
            onContextMenu={(e) => e.preventDefault()}
          >
            {state.items.map((item, i) =>
              item.separator ? (
                <div key={`sep-${i}`} className="my-1 h-px bg-border" />
              ) : (
                <button
                  key={`${item.label}-${i}`}
                  type="button"
                  disabled={item.disabled}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm outline-none transition-colors',
                    item.disabled
                      ? 'cursor-not-allowed opacity-40'
                      : 'hover:bg-accent hover:text-accent-foreground',
                    item.danger && !item.disabled && 'text-destructive hover:bg-destructive/10',
                  )}
                  onClick={() => {
                    if (item.disabled) return
                    close()
                    item.onSelect?.()
                  }}
                >
                  {item.icon && <span className="flex size-4 items-center justify-center">{item.icon}</span>}
                  <span>{item.label}</span>
                </button>
              ),
            )}
          </div>,
          document.body,
        )}
    </Ctx.Provider>
  )
}

export function useContextMenu(): ContextMenuApi {
  const ctx = React.useContext(Ctx)
  if (!ctx) throw new Error('useContextMenu must be used within ContextMenuProvider')
  return ctx
}
