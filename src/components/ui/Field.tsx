import { useId, type ComponentProps, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

const controlClasses =
  'w-full rounded-xl border border-line-strong bg-abyss-900/70 px-3.5 text-sm text-ink placeholder:text-faint transition focus:border-brand-400/70 focus:bg-abyss-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 disabled:cursor-not-allowed disabled:opacity-60'

export function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
  className,
}: {
  label: string
  hint?: string
  error?: string | null
  htmlFor?: string
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <label
        htmlFor={htmlFor}
        className="flex items-center justify-between text-xs font-medium tracking-wide text-ink-soft"
      >
        <span>{label}</span>
        {hint ? <span className="font-normal text-faint">{hint}</span> : null}
      </label>
      {children}
      {error ? <p className="text-xs text-danger">{error}</p> : null}
    </div>
  )
}

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(controlClasses, 'h-10', className)} {...props} />
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn(controlClasses, 'min-h-24 py-2.5 leading-relaxed', className)} {...props} />
}

type SelectProps = ComponentProps<'select'> & {
  wrapperClassName?: string
}

export function Select({ className, wrapperClassName, children, ...props }: SelectProps) {
  const id = useId()
  return (
    <div className={cn('relative', wrapperClassName)}>
      <select
        id={props.id ?? id}
        className={cn(controlClasses, 'h-10 cursor-pointer appearance-none pr-9', className)}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-muted"
        aria-hidden
      />
    </div>
  )
}

export function Checkbox({
  label,
  description,
  className,
  ...props
}: Omit<ComponentProps<'input'>, 'type'> & { label: string; description?: string }) {
  return (
    <label
      className={cn(
        'flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-abyss-900/40 p-3.5 transition hover:border-line-strong',
        className,
      )}
    >
      <input
        type="checkbox"
        className="mt-0.5 h-4 w-4 cursor-pointer accent-brand-500"
        {...props}
      />
      <span className="min-w-0">
        <span className="block text-sm font-medium text-ink">{label}</span>
        {description ? (
          <span className="mt-0.5 block text-xs leading-relaxed text-muted">{description}</span>
        ) : null}
      </span>
    </label>
  )
}
