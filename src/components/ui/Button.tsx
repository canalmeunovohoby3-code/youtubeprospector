import type { ComponentProps } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline'
type ButtonSize = 'sm' | 'md' | 'lg' | 'icon'

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'border border-brand-400/30 bg-brand-600 text-white shadow-[0_14px_34px_-14px_rgba(37,99,235,0.9)] hover:bg-brand-500 active:bg-brand-600',
  secondary:
    'border border-line-strong bg-white/[0.04] text-ink-soft hover:border-brand-400/40 hover:bg-white/[0.07] hover:text-ink',
  ghost: 'border border-transparent text-muted hover:bg-white/[0.05] hover:text-ink',
  danger:
    'border border-danger/25 bg-danger/10 text-danger hover:border-danger/40 hover:bg-danger/15',
  outline:
    'border border-brand-400/40 bg-transparent text-brand-200 hover:bg-brand-500/10 hover:text-brand-100',
}

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'h-8 gap-1.5 rounded-lg px-3 text-xs',
  md: 'h-10 gap-2 rounded-xl px-4 text-sm',
  lg: 'h-11 gap-2 rounded-xl px-5 text-sm',
  icon: 'h-9 w-9 rounded-lg',
}

type ButtonProps = ComponentProps<'button'> & {
  variant?: ButtonVariant
  size?: ButtonSize
  loading?: boolean
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  className,
  children,
  disabled,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        'inline-flex cursor-pointer items-center justify-center font-medium transition-all duration-150 select-none',
        'disabled:cursor-not-allowed disabled:opacity-50',
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
      {children}
    </button>
  )
}
