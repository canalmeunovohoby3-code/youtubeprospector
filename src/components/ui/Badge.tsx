import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export type BadgeTone = 'brand' | 'success' | 'warning' | 'danger' | 'neutral'

const toneClasses: Record<BadgeTone, string> = {
  brand: 'border-brand-400/25 bg-brand-500/10 text-brand-200',
  success: 'border-success/25 bg-success/10 text-success',
  warning: 'border-warning/25 bg-warning/10 text-warning',
  danger: 'border-danger/25 bg-danger/10 text-danger',
  neutral: 'border-line-strong bg-white/[0.04] text-muted',
}

type BadgeProps = ComponentProps<'span'> & {
  tone?: BadgeTone
}

export function Badge({ tone = 'neutral', className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tracking-wide whitespace-nowrap',
        toneClasses[tone],
        className,
      )}
      {...props}
    />
  )
}

export function StatusDot({ tone = 'neutral' }: { tone?: BadgeTone }) {
  const dotClasses: Record<BadgeTone, string> = {
    brand: 'bg-brand-400',
    success: 'bg-success',
    warning: 'bg-warning',
    danger: 'bg-danger',
    neutral: 'bg-faint',
  }
  return <span className={cn('h-1.5 w-1.5 rounded-full', dotClasses[tone])} aria-hidden />
}
