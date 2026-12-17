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

  return <Navigate to="/login" replace />
}
