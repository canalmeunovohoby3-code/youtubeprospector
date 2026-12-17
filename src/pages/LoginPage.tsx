import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  CheckCircle2,
  Clapperboard,
  Lightbulb,
  Lock,
  Mail,
  Radar,
  ScanSearch,
  ShieldCheck,
} from 'lucide-react'
import { BrandLogo } from '@/components/brand/Logo'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'
import { env } from '@/lib/env'
import { useAuth } from '@/hooks/useAuth'
import { sendPasswordReset } from '@/services/supabase/auth'

type Mode = 'signin' | 'signup' | 'reset'

const highlights = [
  { icon: Radar, text: 'Radar de nichos, vídeos fora da curva e lacunas de mercado.' },
  { icon: ScanSearch, text: 'Auditoria estratégica de canais próprios e concorrentes.' },
  { icon: Lightbulb, text: 'Ideias originais ancoradas em pesquisas reais, não em achismos.' },
  { icon: Clapperboard, text: 'Roteiros, storyboards e prompts prontos para produção.' },
]

function friendlyAuthError(message: string): string {
  const lower = message.toLowerCase()
  if (lower.includes('invalid login credentials')) return 'E-mail ou senha incorretos.'
  if (lower.includes('email not confirmed')) return 'Confirme seu e-mail antes de entrar.'
  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return 'Este e-mail já possui cadastro.'
  }
  if (lower.includes('password should be at least')) {
    return 'A senha deve ter pelo menos 6 caracteres.'
  }
  if (lower.includes('rate limit') || lower.includes('too many')) {
    return 'Muitas tentativas. Aguarde alguns minutos e tente novamente.'
  }
  if (lower.includes('failed to fetch') || lower.includes('networkerror')) {
    return 'Não foi possível conectar ao Supabase. Verifique as variáveis de ambiente e sua conexão.'
  }
  return message
}

export function LoginPage() {
  const { previewMode, configured, session, signIn, signUp } = useAuth()
  const navigate = useNavigate()
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  if (previewMode) return <Navigate to="/" replace />
  if (session) return <Navigate to="/" replace />

  const switchMode = (next: Mode) => {
    setMode(next)
    setError(null)
    setNotice(null)
    setPassword('')
    setConfirmPassword('')
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    setNotice(null)

    const cleanEmail = email.trim()
    if (!cleanEmail) {
      setError('Informe seu e-mail.')
      return
    }

    if (mode === 'reset') {
      setSubmitting(true)
      try {
        await sendPasswordReset(cleanEmail)
        setNotice(
          'Se este e-mail estiver cadastrado, você receberá um link para redefinir a senha.',
        )
      } catch (resetError) {
        setError(friendlyAuthError(resetError instanceof Error ? resetError.message : 'Falha ao enviar o e-mail.'))
      } finally {
        setSubmitting(false)
      }
      return
    }

    if (!password) {
      setError('Informe sua senha.')
      return
    }

    if (mode === 'signup') {
      if (password.length < 6) {
        setError('A senha deve ter pelo menos 6 caracteres.')
        return
      }
      if (password !== confirmPassword) {
        setError('As senhas não coincidem.')
        return
      }
    }

    setSubmitting(true)
    try {
      if (mode === 'signin') {
        const result = await signIn(cleanEmail, password)
        if (result.error) {
          setError(friendlyAuthError(result.error))
          return
        }
        navigate('/', { replace: true })
      } else {
        const result = await signUp(cleanEmail, password)
        if (result.error) {
          setError(friendlyAuthError(result.error))
          return
        }
        if (result.needsConfirmation) {
          setNotice(
            'Conta criada. Verifique sua caixa de entrada e confirme o e-mail antes de entrar.',
          )
          setMode('signin')
        } else {
          navigate('/', { replace: true })
        }
      }
    } catch (submitError) {
      setError(
        friendlyAuthError(
          submitError instanceof Error ? submitError.message : 'Não foi possível concluir a operação.',
        ),
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="app-backdrop min-h-screen lg:grid lg:grid-cols-[1.08fr_0.92fr]">
      <section className="relative hidden overflow-hidden border-r border-line/60 px-12 py-12 lg:flex lg:flex-col lg:justify-between xl:px-16">
        <div
          className="surface-grid pointer-events-none absolute inset-0 opacity-50 [mask-image:radial-gradient(ellipse_at_top_left,black,transparent_70%)]"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute -top-40 -left-24 h-[420px] w-[420px] rounded-full bg-brand-600/20 blur-[110px]"
          aria-hidden
        />
        <div className="relative">
          <BrandLogo />
        </div>

        <div className="relative max-w-xl">
          <p className="mb-4 text-[11px] font-semibold tracking-[0.2em] text-brand-400 uppercase">
            Inteligência de mercado para YouTube
          </p>
          <h1 className="font-display text-[40px] leading-[1.08] font-semibold tracking-[-0.03em] text-ink xl:text-[46px]">
            Decisões de conteúdo sustentadas por dados, não por intuição.
          </h1>
          <p className="mt-5 max-w-lg text-[15px] leading-relaxed text-muted">
            Uma central privada que pesquisa o mercado, encontra padrões de desempenho, identifica
            oportunidades e entrega projetos prontos para produção.
          </p>

          <ul className="mt-9 space-y-3.5">
            {highlights.map((item) => {
              const Icon = item.icon
              return (
                <li key={item.text} className="flex items-center gap-3.5 text-sm text-ink-soft">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-brand-400/20 bg-brand-500/10 text-brand-300">
                    <Icon className="h-4 w-4" aria-hidden />
                  </span>
                  {item.text}
                </li>
              )
            })}
          </ul>
        </div>

        <div className="relative flex items-center gap-2 text-xs text-faint">
          <ShieldCheck className="h-4 w-4" aria-hidden />
          Plataforma privada · Acesso restrito · Dados isolados por usuário
        </div>
      </section>

      <section className="flex min-h-screen flex-col px-5 py-8 sm:px-10 lg:min-h-0 lg:justify-center lg:px-12">
        <div className="mb-10 lg:hidden">
          <BrandLogo />
        </div>

        <div className="animate-fade-up mx-auto w-full max-w-[420px]">
          <div className="mb-8">
            <p className="text-[11px] font-semibold tracking-[0.18em] text-brand-400 uppercase">
              {mode === 'signin' ? 'Acesso privado' : mode === 'signup' ? 'Configuração inicial' : 'Recuperar acesso'}
            </p>
            <h2 className="mt-2 font-display text-[26px] font-semibold tracking-[-0.02em] text-ink">
              {mode === 'signin'
                ? 'Entrar no workspace'
                : mode === 'signup'
                  ? 'Criar conta de acesso'
                  : 'Redefinir senha'}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              {mode === 'signin'
                ? 'Use as credenciais cadastradas no seu projeto Supabase.'
                : mode === 'signup'
                  ? 'Crie o usuário administrador da sua plataforma privada.'
                  : 'Informe seu e-mail para receber o link de redefinição.'}
            </p>
          </div>

          {!configured ? (
            <Alert tone="warning" className="mb-5">
              Supabase não configurado. Preencha <code className="text-xs">VITE_SUPABASE_URL</code> e{' '}
              <code className="text-xs">VITE_SUPABASE_ANON_KEY</code> em{' '}
              <code className="text-xs">.env.local</code> e reinicie o servidor.
            </Alert>
          ) : null}

          {notice ? (
            <Alert tone="success" className="mb-5">
              {notice}
            </Alert>
          ) : null}
          {error ? (
            <Alert tone="danger" className="mb-5">
              {error}
            </Alert>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <Field label="E-mail" htmlFor="login-email">
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-faint"
                  aria-hidden
                />
                <Input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  placeholder="voce@exemplo.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="pl-10"
                  disabled={submitting}
                />
              </div>
            </Field>

            {mode !== 'reset' ? (
              <Field
                label="Senha"
                htmlFor="login-password"
                hint={mode === 'signup' ? 'mínimo de 6 caracteres' : undefined}
              >
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-faint"
                    aria-hidden
                  />
                  <Input
                    id="login-password"
                    type="password"
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                    placeholder="••••••••"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="pl-10"
                    disabled={submitting}
                  />
                </div>
              </Field>
            ) : null}

            {mode === 'signup' ? (
              <Field label="Confirmar senha" htmlFor="login-confirm-password">
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-faint"
                    aria-hidden
                  />
                  <Input
                    id="login-confirm-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="••••••••"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    className="pl-10"
                    disabled={submitting}
                  />
                </div>
              </Field>
            ) : null}

            <Button type="submit" size="lg" className="mt-2 w-full" loading={submitting}>
              {mode === 'signin' ? 'Entrar na plataforma' : mode === 'signup' ? 'Criar conta' : 'Enviar link de redefinição'}
              {!submitting ? <ArrowRight className="h-4 w-4" aria-hidden /> : null}
            </Button>
          </form>

          <div className="mt-6 space-y-3 text-center text-sm">
            {mode === 'signin' ? (
              <>
                <button
                  type="button"
                  onClick={() => switchMode('reset')}
                  className="cursor-pointer text-muted transition hover:text-brand-200"
                >
                  Esqueci minha senha
                </button>
                {env.allowSignup ? (
                  <p className="text-muted">
                    Primeiro acesso?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('signup')}
                      className="cursor-pointer font-medium text-brand-300 transition hover:text-brand-200"
                    >
                      Criar conta
                    </button>
                  </p>
                ) : null}
              </>
            ) : (
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className="cursor-pointer font-medium text-brand-300 transition hover:text-brand-200"
              >
                Voltar para o login
              </button>
            )}
          </div>

          {mode === 'signup' ? (
            <div className="mt-6 flex gap-2.5 rounded-xl border border-line bg-panel/60 px-4 py-3 text-xs leading-relaxed text-muted">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-300" aria-hidden />
              <span>
                Após criar seu usuário, defina{' '}
                <code className="rounded bg-white/[0.06] px-1 py-0.5">VITE_ALLOW_SIGNUP=false</code>{' '}
                e desative novos cadastros no painel do Supabase para manter a plataforma privada.
              </span>
            </div>
          ) : null}
        </div>
      </section>
    </div>
  )
}
