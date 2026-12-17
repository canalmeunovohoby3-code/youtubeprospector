import { useLocation } from 'react-router-dom'
import { Eye, LogOut, Menu, ShieldCheck } from 'lucide-react'
import { findNavItem } from '@/config/navigation'
import { useAuth } from '@/hooks/useAuth'
import { cn, getInitials } from '@/lib/utils'
import { Badge } from '@/components/ui/Badge'
import { ThemeToggle } from '@/components/ui/ThemeToggle'

export function Header({ onOpenSidebar }: { onOpenSidebar: () => void }) {
  const location = useLocation()
  const { configured, previewMode, user, signOut } = useAuth()
  const current = findNavItem(location.pathname)
  const email = user?.email ?? ''

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-line/60 bg-abyss-950/75 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenSidebar}
          className="cursor-pointer rounded-lg border border-line p-2 text-muted transition hover:bg-overlay-3 hover:text-ink lg:hidden"
          aria-label="Abrir menu de navegação"
        >
          <Menu className="h-4 w-4" aria-hidden />
        </button>
        <div className="min-w-0">
          <p className="text-[10px] font-medium tracking-[0.16em] text-faint uppercase">
            Workspace
          </p>
          <p className="truncate text-sm font-medium text-ink-soft">
            {current?.label ?? 'YouTube Intelligence'}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        <ThemeToggle />
        {configured && user ? (
          <Badge tone="success" className="hidden sm:inline-flex">
            <ShieldCheck className="h-3 w-3" aria-hidden />
            Sessão privada
          </Badge>
        ) : configured && previewMode ? (
          <Badge tone="warning" className="hidden sm:inline-flex">
            <Eye className="h-3 w-3" aria-hidden />
            Acesso direto
          </Badge>
        ) : previewMode ? (
          <Badge tone="warning" className="hidden sm:inline-flex">
            <Eye className="h-3 w-3" aria-hidden />
            Visualização local
          </Badge>
        ) : null}

        {user ? (
          <div className="flex items-center gap-2.5">
            <div className="hidden items-center gap-2.5 sm:flex">
              <div
                className={cn(
                  'flex h-8 w-8 items-center justify-center rounded-lg border border-brand-400/25 bg-brand-500/10 text-[11px] font-semibold text-brand-200',
                )}
                aria-hidden
              >
                {getInitials(email || 'U')}
              </div>
              <div className="hidden max-w-[180px] md:block">
                <p className="truncate text-xs font-medium text-ink-soft">{email}</p>
                <p className="text-[10px] text-faint">Acesso privado</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void signOut()}
              className="cursor-pointer rounded-lg border border-line p-2 text-muted transition hover:border-danger/30 hover:bg-danger/10 hover:text-danger"
              title="Sair da conta"
              aria-label="Sair da conta"
            >
              <LogOut className="h-4 w-4" aria-hidden />
            </button>
          </div>
        ) : null}
      </div>
    </header>
  )
}
