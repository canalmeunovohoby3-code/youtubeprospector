import { useState } from 'react'
import { Outlet } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { Alert } from '@/components/ui/Alert'
import { Header } from './Header'
import { Sidebar } from './Sidebar'

export function AppShell() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const { configured, previewMode } = useAuth()

  return (
    <div className="app-backdrop min-h-screen">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex min-h-screen flex-col lg:pl-[272px]">
        <Header onOpenSidebar={() => setSidebarOpen(true)} />
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-7 sm:px-6 lg:px-8 lg:py-8">
          {previewMode ? (
            configured ? (
              <Alert
                tone="warning"
                title="Acesso direto — sem sessão autenticada"
                className="mb-6 animate-fade-up"
              >
                A autenticação está temporariamente desativada e a navegação está liberada. As
                operações no banco continuam protegidas pela RLS e exigem uma sessão autenticada;
                por isso os dados e cadastros ficam indisponíveis neste modo. Nenhuma política de
                segurança foi alterada.
              </Alert>
            ) : (
              <Alert
                tone="warning"
                title="Modo visualização local"
                className="mb-6 animate-fade-up"
              >
                O Supabase ainda não está configurado. A interface e a navegação funcionam, mas os
                módulos exibem apenas estados vazios e nenhuma alteração é persistida. Configure o
                arquivo <code className="rounded bg-code-bg px-1 py-0.5 text-[11px]">.env.local</code>{' '}
                para ativar o banco de dados.
              </Alert>
            )
          ) : null}
          <Outlet />
        </main>
        <footer className="border-t border-line/50 px-4 py-4 text-center text-[11px] text-faint sm:px-6 lg:px-8">
          YouTube Intelligence · Plataforma privada de inteligência de mercado
        </footer>
      </div>
    </div>
  )
}
