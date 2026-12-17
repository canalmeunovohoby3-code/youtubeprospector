import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Card } from './Card'

type StatCardProps = {
  label: string
  value: string | number
  hint?: string
  icon: LucideIcon
  loading?: boolean
  className?: string
}

export function StatCard({ label, value, hint, icon: Icon, loading, className }: StatCardProps) {
  return (
    <Card className={cn('relative overflow-hidden p-5', className)}>
      <div
        className="pointer-events-none absolute -top-16 -right-12 h-36 w-36 rounded-full bg-brand-500/10 blur-2xl"
        aria-hidden
      />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium tracking-wide text-muted">{label}</p>
          <p className="mt-2 font-display text-3xl font-semibold tracking-[-0.03em] text-ink tabular-nums">
            {loading ? <span className="text-faint">—</span> : value}
          </p>
          {hint ? <p className="mt-1.5 text-xs leading-relaxed text-faint">{hint}</p> : null}
        </div>
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand-400/20 bg-brand-500/10 text-brand-300">
          <Icon className="h-[18px] w-[18px]" aria-hidden />
        </div>
      </div>
    </Card>
  )
}
