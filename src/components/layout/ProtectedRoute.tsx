import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { BrandMark } from '@/components/brand/Logo'
import { Spinner } from '@/components/ui/Spinner'

function FullScreenLoader() {
  return (
    <div className="app-backdrop flex min-h-screen flex-col items-center justify-center gap-4">
      <BrandMark className="h-11 w-11" />
      <div className="flex items-center gap-2 text-sm text-muted">
        <Spinner />
        Verificando sessão…
      </div>
    </div>
  )
}

export function ProtectedRoute() {
  const { configured, previewMode, loading, session } = useAuth()

  if (configured) {
    if (loading) return <FullScreenLoader />
    if (!session) return <Navigate to="/login" replace />
    return <Outlet />
  }

  if (previewMode) return <Outlet />

  return <SetupRequired />
}

function SetupRequired() {
  const url = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173'
  return (
    <div className="app-backdrop flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-xl rounded-2xl border border-line-strong bg-panel p-7 shadow-panel">
        <BrandMark className="h-11 w-11" />
        <h1 className="mt-5 font-display text-2xl font-semibold tracking-[-0.02em] text-ink">
          Supabase não configurado
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Para usar a plataforma com autenticação e banco de dados, configure as variáveis públicas
          do Supabase no arquivo <code className="rounded bg-white/[0.06] px-1.5 py-0.5 text-xs">.env.local</code>.
          Nenhuma chave secreta deve ser colocada no frontend.
        </p>
        <ol className="mt-6 space-y-3 text-sm text-ink-soft">
          <li className="flex gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-brand-400/30 bg-brand-500/10 text-xs font-semibold text-brand-200">
              1
            </span>
            <span>
              Copie <code className="rounded bg-white/[0.06] px-1.5 py-0.5 text-xs">.env.example</code>{' '}
              para <code className="rounded bg-white/[0.06] px-1.5 py-0.5 text-xs">.env.local</code>.
            </span>
          </li>
          <li className="flex gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-brand-400/30 bg-brand-500/10 text-xs font-semibold text-brand-200">
              2
            </span>
            <span>
              Preencha <code className="rounded bg-white/[0.06] px-1.5 py-0.5 text-xs">VITE_SUPABASE_URL</code>{' '}
              e <code className="rounded bg-white/[0.06] px-1.5 py-0.5 text-xs">VITE_SUPABASE_ANON_KEY</code>{' '}
              com os dados do seu projeto Supabase.
            </span>
          </li>
          <li className="flex gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-brand-400/30 bg-brand-500/10 text-xs font-semibold text-brand-200">
              3
            </span>
            <span>Reinicie o servidor local e recarregue a página.</span>
          </li>
        </ol>
        <div className="mt-6 rounded-xl border border-line bg-abyss-900/60 p-4 text-xs leading-relaxed text-muted">
          Em desenvolvimento, sem o Supabase configurado, a aplicação abre em modo de visualização
          local. Em produção, esta tela permanece ativa até a configuração ser concluída.
          <br />
          Origem atual: <span className="text-ink-soft">{url}</span>
        </div>
      </div>
    </div>
  )
}
