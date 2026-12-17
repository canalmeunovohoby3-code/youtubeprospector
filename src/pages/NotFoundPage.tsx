import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { BrandLogo } from '@/components/brand/Logo'

export function NotFoundPage() {
  return (
    <div className="app-backdrop flex min-h-screen flex-col items-center justify-center px-6 py-16 text-center">
      <BrandLogo />
      <p className="mt-12 font-mono text-xs font-semibold tracking-[0.3em] text-brand-400">ERRO 404</p>
      <h1 className="mt-3 font-display text-3xl font-semibold tracking-[-0.02em] text-ink">
        Módulo não encontrado
      </h1>
      <p className="mt-3 max-w-md text-sm leading-relaxed text-muted">
        O endereço acessado não corresponde a nenhum módulo da plataforma. Volte ao dashboard para
        continuar.
      </p>
      <Link
        to="/"
        className="mt-8 inline-flex h-10 items-center gap-2 rounded-xl border border-brand-400/30 bg-brand-600 px-4 text-sm font-medium text-white transition hover:bg-brand-500"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Voltar ao dashboard
      </Link>
    </div>
  )
}
