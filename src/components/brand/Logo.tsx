import { useId } from 'react'
import { cn } from '@/lib/utils'

export function BrandMark({ className }: { className?: string }) {
  const gradientId = useId()
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      className={cn('h-9 w-9 shrink-0', className)}
      aria-hidden
    >
      <defs>
        <linearGradient id={`${gradientId}-bg`} x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
          <stop stopColor="#1E3A8A" />
          <stop offset="1" stopColor="#0B1630" />
        </linearGradient>
        <linearGradient id={`${gradientId}-accent`} x1="16" y1="15" x2="34" y2="34" gradientUnits="userSpaceOnUse">
          <stop stopColor="#B9DCFF" />
          <stop offset="1" stopColor="#3B82F6" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="13" fill={`url(#${gradientId}-bg)`} />
      <rect
        x="2.5"
        y="2.5"
        width="43"
        height="43"
        rx="12.5"
        stroke="#8EC5FF"
        strokeOpacity="0.32"
      />
      <path d="M20 16.5V31.5L32 24L20 16.5Z" fill={`url(#${gradientId}-accent)`} />
      <path
        d="M11 33.5H16M32.5 14.5H37"
        stroke="#8EC5FF"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeOpacity="0.7"
      />
    </svg>
  )
}

export function BrandLogo({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <BrandMark />
      <div className="min-w-0 leading-none">
        <p className="font-display text-[15px] font-semibold tracking-[-0.015em] text-ink">
          YouTube <span className="text-brand-300">Intelligence</span>
        </p>
        <p className="mt-1.5 text-[9px] font-medium tracking-[0.22em] text-faint uppercase">
          Market Intelligence Suite
        </p>
      </div>
    </div>
  )
}
