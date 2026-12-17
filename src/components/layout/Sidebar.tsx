import { NavLink } from 'react-router-dom'
import { X } from 'lucide-react'
import { navigation, secondaryNavigation } from '@/config/navigation'
import { useAuth } from '@/hooks/useAuth'
import { APP_PHASE, APP_VERSION } from '@/lib/env'
import { cn } from '@/lib/utils'
import { BrandLogo } from '@/components/brand/Logo'
import { StatusDot } from '@/components/ui/Badge'

export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { configured, previewMode } = useAuth()
  const connected = configured && !previewMode

  return (
    <>
      {open ? (
        <button
          type="button"
          className="fixed inset-0 z-40 cursor-default bg-scrim/70 backdrop-blur-sm lg:hidden"
          onClick={onClose}
          aria-label="Fechar menu de navegação"
        />
      ) : null}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-[272px] flex-col border-r border-line/70 bg-abyss-900/95 backdrop-blur-xl transition-transform duration-200 lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
        aria-label="Navegação principal"
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-line/60 px-5">
          <BrandLogo />
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1.5 text-muted transition hover:bg-overlay-3 hover:text-ink lg:hidden"
            aria-label="Fechar menu"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <nav className="no-scrollbar flex flex-1 flex-col overflow-y-auto px-3 py-5">
          <div className="space-y-6">
            {navigation.map((group) => (
              <div key={group.label}>
                <p className="mb-2 px-3 text-[10px] font-semibold tracking-[0.18em] text-faint uppercase">
                  {group.label}
                </p>
                <ul className="space-y-1">
                  {group.items.map((item) => {
                    const Icon = item.icon
                    return (
                      <li key={item.to}>
                        <NavLink
                          to={item.to}
                          end={item.end}
                          onClick={onClose}
                          className={({ isActive }) =>
                            cn(
                              'group relative flex items-center gap-3 rounded-xl border px-3 py-2.5 text-[13.5px] font-medium transition-all duration-150',
                              isActive
                                ? 'border-brand-400/20 bg-gradient-to-r from-brand-600/25 via-brand-500/10 to-transparent text-ink'
                                : 'border-transparent text-muted hover:bg-overlay-2 hover:text-ink-soft',
                            )
                          }
                        >
                          {({ isActive }) => (
                            <>
                              {isActive ? (
                                <span
                                  className="absolute top-1/2 left-0 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-brand-400"
                                  aria-hidden
                                />
                              ) : null}
                              <Icon
                                className={cn(
                                  'h-[17px] w-[17px] shrink-0 transition-colors',
                                  isActive ? 'text-brand-300' : 'text-faint group-hover:text-muted',
                                )}
                                aria-hidden
                              />
                              <span className="flex-1 truncate">{item.label}</span>
                            </>
                          )}
                        </NavLink>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </div>

          <div className="mt-auto space-y-0.5 border-t border-line/60 pt-4">
            <p className="mb-1.5 px-3 text-[10px] font-semibold tracking-[0.18em] text-faint uppercase">
              Sistema
            </p>
            {secondaryNavigation.map((item) => {
              const Icon = item.icon
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={onClose}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors',
                      isActive
                        ? 'bg-overlay-2 text-ink-soft'
                        : 'text-muted hover:bg-overlay-1 hover:text-ink-soft',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        className={cn('h-[15px] w-[15px] shrink-0', isActive ? 'text-brand-300' : 'text-faint')}
                        aria-hidden
                      />
                      <span className="flex-1 truncate">{item.label}</span>
                    </>
                  )}
                </NavLink>
              )
            })}
          </div>
        </nav>

        <div className="shrink-0 border-t border-line/60 p-4">
          <div className="rounded-xl border border-line bg-abyss-850/80 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold tracking-wide text-ink-soft">
                {APP_PHASE}
              </span>
              <span className="font-mono text-[10px] text-faint">v{APP_VERSION}</span>
            </div>
            <div className="mt-2.5 flex items-center gap-2 text-[11px] text-muted">
              <StatusDot tone={connected ? 'success' : configured || previewMode ? 'warning' : 'danger'} />
              {connected
                ? 'Supabase conectado'
                : configured
                  ? 'Acesso direto · sem sessão'
                  : previewMode
                    ? 'Visualização local'
                    : 'Supabase pendente'}
            </div>
          </div>
        </div>
      </aside>
    </>
  )
}
