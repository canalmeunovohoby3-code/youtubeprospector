export function Skeleton({ className }: { className?: string }) {
  return <div className={`animate-pulse-soft rounded-xl border border-line/60 bg-abyss-900/60 ${className ?? ''}`} />
}
