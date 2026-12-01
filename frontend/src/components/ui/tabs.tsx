import { cn } from '@/lib/utils'

interface TabsProps {
  value: string
  onValueChange: (v: string) => void
  items: readonly { value: string; label: string }[]
  className?: string
}

export function Tabs({ value, onValueChange, items, className }: TabsProps) {
  return (
    <div className={cn('flex items-center gap-1 overflow-x-auto', className)}>
      {items.map((it) => (
        <button
          key={it.value}
          type="button"
          onClick={() => onValueChange(it.value)}
          className={cn(
            'shrink-0 rounded-md px-3 py-1.5 text-sm transition-colors',
            value === it.value
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:bg-accent hover:text-foreground',
          )}
        >
          {it.label}
        </button>
      ))}
    </div>
  )
}
