import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('h-4 w-4 animate-spin text-brand-300', className)} aria-hidden />
}

export function LoadingState({ label = 'Carregando…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2.5 rounded-2xl border border-line/70 bg-panel/40 py-16 text-sm text-muted">
      <Spinner />
      <span>{label}</span>
    </div>
  )
}
