import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export type TabItem<T extends string> = {
  value: T
  label: string
  icon?: LucideIcon
  count?: number
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
  className,
}: {
  items: TabItem<T>[]
  value: T
  onChange: (value: T) => void
  className?: string
}) {
  return (
    <div
      role="tablist"
      className={cn(
        'no-scrollbar -mx-1 flex items-center gap-1 overflow-x-auto px-1 pb-1',
        className,
      )}
    >
      {items.map((item) => {
        const Icon = item.icon
        const active = item.value === value
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.value)}
            className={cn(
              'inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-[13px] font-medium transition-all duration-150',
              active
                ? 'border-brand-400/30 bg-brand-500/15 text-brand-100 shadow-[inset_0_0_0_1px_rgba(89,166,255,0.12)]'
                : 'border-line bg-panel/60 text-muted hover:border-line-strong hover:text-ink-soft',
            )}
          >
            {Icon ? (
              <Icon
                className={cn('h-4 w-4', active ? 'text-brand-300' : 'text-faint')}
                aria-hidden
              />
            ) : null}
            {item.label}
            {typeof item.count === 'number' ? (
              <span className="font-mono text-[10px] text-faint tabular-nums">{item.count}</span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}
