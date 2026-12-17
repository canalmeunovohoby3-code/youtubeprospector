import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from '@/components/layout/AppShell'
import { ProtectedRoute } from '@/components/layout/ProtectedRoute'
import { ToastProvider } from '@/components/ui/ToastProvider'
import { Spinner } from '@/components/ui/Spinner'
import { AuthProvider } from '@/hooks/AuthProvider'
import { ThemeProvider } from '@/hooks/ThemeProvider'
import { LoginPage } from '@/pages/LoginPage'
import { NotFoundPage } from '@/pages/NotFoundPage'

const DashboardPage = lazy(() =>
  import('@/pages/DashboardPage').then((module) => ({ default: module.DashboardPage })),
)
const PesquisarPage = lazy(() =>
  import('@/pages/PesquisarPage').then((module) => ({ default: module.PesquisarPage })),
)
const CriarPage = lazy(() =>
  import('@/pages/CriarPage').then((module) => ({ default: module.CriarPage })),
)
const ProduzirPage = lazy(() =>
  import('@/pages/ProduzirPage').then((module) => ({ default: module.ProduzirPage })),
)
const IntegracoesPage = lazy(() =>
  import('@/pages/IntegracoesPage').then((module) => ({ default: module.IntegracoesPage })),
)
const CanaisPage = lazy(() =>
  import('@/pages/CanaisPage').then((module) => ({ default: module.CanaisPage })),
)
const SettingsPage = lazy(() =>
  import('@/pages/SettingsPage').then((module) => ({ default: module.SettingsPage })),
)

function RouteFallback() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center gap-2.5 text-sm text-muted">
      <Spinner />
      Carregando módulo…
    </div>
  )
}

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <AuthProvider>
          <ToastProvider>
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route element={<ProtectedRoute />}>
                <Route element={<AppShell />}>
                  <Route index element={<DashboardPage />} />

                  {/* Quatro áreas principais */}
                  <Route path="pesquisar" element={<PesquisarPage />} />
                  <Route path="criar" element={<CriarPage />} />
                  <Route path="produzir" element={<ProduzirPage />} />
                  <Route path="integracoes" element={<IntegracoesPage />} />

                  {/* Área secundária */}
                  <Route path="canais" element={<CanaisPage />} />
                  <Route path="configuracoes" element={<SettingsPage />} />

                  {/* Rotas antigas redirecionadas para os novos workspaces */}
                  <Route path="radar" element={<Navigate to="/pesquisar" replace />} />
                  <Route
                    path="auditoria"
                    element={<Navigate to="/pesquisar?aba=concorrentes" replace />}
                  />
                  <Route path="ideias" element={<Navigate to="/criar" replace />} />
                  <Route path="roteiros" element={<Navigate to="/criar?aba=roteiros" replace />} />
                  <Route
                    path="storyboard"
                    element={<Navigate to="/produzir?aba=storyboard" replace />}
                  />
                  <Route
                    path="planejamento"
                    element={<Navigate to="/produzir?aba=planejamento" replace />}
                  />
                  <Route
                    path="monitoramento"
                    element={<Navigate to="/canais?aba=monitoramento" replace />}
                  />
                  <Route path="apis" element={<Navigate to="/integracoes" replace />} />
                </Route>
              </Route>
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
          </ToastProvider>
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  )
}
