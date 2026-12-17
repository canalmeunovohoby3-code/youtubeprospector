import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Badge } from './Badge'

type EmptyStateProps = {
  icon: LucideIcon
  title: string
  description: string
  action?: ReactNode
  hint?: string
  className?: string
}

export function EmptyState({ icon: Icon, title, description, action, hint, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-2xl border border-dashed border-line-strong bg-panel/40 px-6 py-14 text-center',
        className,
      )}
    >
      <div className="relative mb-5">
        <div className="absolute inset-0 rounded-2xl bg-brand-500/25 blur-xl" aria-hidden />
        <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-brand-400/25 bg-gradient-to-br from-brand-500/20 to-brand-900/40 text-brand-300">
          <Icon className="h-6 w-6" aria-hidden />
        </div>
      </div>
      <h3 className="font-display text-base font-semibold tracking-[-0.01em] text-ink">{title}</h3>
      <p className="mt-2 max-w-lg text-sm leading-relaxed text-muted">{description}</p>
      {hint ? (
        <Badge tone="brand" className="mt-4">
          {hint}
        </Badge>
      ) : null}
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  )
}
