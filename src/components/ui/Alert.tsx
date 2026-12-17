import type { ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react'
import { cn } from '@/lib/utils'

type AlertTone = 'info' | 'warning' | 'danger' | 'success'

const toneClasses: Record<AlertTone, string> = {
  info: 'border-brand-400/25 bg-brand-500/[0.07] text-brand-100',
  warning: 'border-warning/25 bg-warning/[0.07] text-warning-ink',
  danger: 'border-danger/25 bg-danger/[0.08] text-danger-ink',
  success: 'border-success/25 bg-success/[0.07] text-success-ink',
}

const toneIcons: Record<AlertTone, typeof Info> = {
  info: Info,
  warning: AlertTriangle,
  danger: XCircle,
  success: CheckCircle2,
}

export function Alert({
  tone = 'info',
  title,
  children,
  className,
}: {
  tone?: AlertTone
  title?: string
  children?: ReactNode
  className?: string
}) {
  const Icon = toneIcons[tone]
  return (
    <div className={cn('flex gap-3 rounded-xl border px-4 py-3.5', toneClasses[tone], className)}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0 opacity-90" aria-hidden />
      <div className="min-w-0 text-[13px] leading-relaxed">
        {title ? <p className="font-semibold text-ink">{title}</p> : null}
        {children ? <div className={cn(title && 'mt-0.5', 'text-ink-soft')}>{children}</div> : null}
      </div>
    </div>
  )
}
