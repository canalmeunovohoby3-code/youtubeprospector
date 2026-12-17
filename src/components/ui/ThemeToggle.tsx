import { Moon, Sun } from 'lucide-react'
import { useTheme } from '@/hooks/useTheme'
import { cn } from '@/lib/utils'

export function ThemeToggle() {
  const { theme, setTheme } = useTheme()

  return (
    <div
      role="group"
      aria-label="Tema da interface"
      className="inline-flex items-center gap-0.5 rounded-lg border border-line bg-panel/70 p-0.5"
    >
      <button
        type="button"
        onClick={() => setTheme('dark')}
        aria-pressed={theme === 'dark'}
        aria-label="Ativar tema escuro"
        title="Tema escuro"
        className={cn(
          'flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition-colors duration-150',
          theme === 'dark'
            ? 'bg-brand-500/15 text-brand-200 shadow-[var(--shadow-tab)]'
            : 'text-faint hover:bg-overlay-2 hover:text-ink-soft',
        )}
      >
        <Moon className="h-3.5 w-3.5" aria-hidden />
      </button>
      <button
        type="button"
        onClick={() => setTheme('light')}
        aria-pressed={theme === 'light'}
        aria-label="Ativar tema claro"
        title="Tema claro"
        className={cn(
          'flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition-colors duration-150',
          theme === 'light'
            ? 'bg-brand-500/15 text-brand-200 shadow-[var(--shadow-tab)]'
            : 'text-faint hover:bg-overlay-2 hover:text-ink-soft',
        )}
      >
        <Sun className="h-3.5 w-3.5" aria-hidden />
      </button>
    </div>
  )
}
