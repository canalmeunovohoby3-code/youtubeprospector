import { useEffect, useState, type FormEvent } from 'react'
import {
  Clock,
  Info,
  KeyRound,
  LogOut,
  Mail,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  UserRound,
} from 'lucide-react'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Field, Input, Select } from '@/components/ui/Field'
import { PageHeader } from '@/components/ui/PageHeader'
import { LoadingState } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/useToast'
import { useAuth } from '@/hooks/useAuth'
import { useQuery } from '@/hooks/useQuery'
import { APP_NAME, APP_PHASE, APP_VERSION } from '@/lib/env'
import { emptyToNull, formatDate, formatDateTime, getErrorMessage } from '@/lib/utils'
import { updatePassword } from '@/services/supabase/auth'
import { ensureProfile, updateProfile } from '@/services/supabase/profile'
import type { Json } from '@/types/database'
import type { Profile, WorkspacePreferences } from '@/types/domain'

const timezones = [
  { value: 'America/Sao_Paulo', label: 'Brasília (America/Sao_Paulo)' },
  { value: 'America/Manaus', label: 'Manaus (America/Manaus)' },
  { value: 'America/Recife', label: 'Recife (America/Recife)' },
  { value: 'America/Lisbon', label: 'Lisboa (America/Lisbon)' },
  { value: 'America/New_York', label: 'Nova York (America/New_York)' },
  { value: 'Europe/London', label: 'Londres (Europe/London)' },
  { value: 'UTC', label: 'UTC' },
]

const languages = [
  { value: 'pt-BR', label: 'Português (Brasil)' },
  { value: 'en', label: 'English' },
  { value: 'es', label: 'Español' },
]

export function SettingsPage() {
  const { configured, previewMode, user, signOut } = useAuth()
  const toast = useToast()

  const profileQuery = useQuery<Profile | null>(
    () =>
      previewMode || !user
        ? Promise.resolve(null)
        : ensureProfile(user.id, user.email?.split('@')[0] ?? null),
    [previewMode, user?.id],
  )
  const profile = profileQuery.data

  const [displayName, setDisplayName] = useState('')
  const [defaultLanguage, setDefaultLanguage] = useState('pt-BR')
  const [defaultTone, setDefaultTone] = useState('')
  const [timezone, setTimezone] = useState('America/Sao_Paulo')
  const [saving, setSaving] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [confirmNewPassword, setConfirmNewPassword] = useState('')
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [updatingPassword, setUpdatingPassword] = useState(false)
  const [signingOut, setSigningOut] = useState(false)

  useEffect(() => {
    if (!profile) return
    setDisplayName(profile.display_name ?? '')
    const preferences = (profile.preferences ?? {}) as WorkspacePreferences
    setDefaultLanguage(preferences.default_language ?? 'pt-BR')
    setDefaultTone(preferences.default_tone ?? '')
    setTimezone(preferences.timezone ?? 'America/Sao_Paulo')
  }, [profile])

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!user) return
    setSaving(true)
    try {
      const currentPreferences = (profile?.preferences ?? {}) as WorkspacePreferences
      const nextPreferences: WorkspacePreferences = {
        ...currentPreferences,
        default_language: defaultLanguage,
        default_tone: emptyToNull(defaultTone) ?? undefined,
        timezone,
      }
      await updateProfile(user.id, {
        display_name: emptyToNull(displayName),
        preferences: nextPreferences as Json,
      })
      toast({ tone: 'success', title: 'Preferências salvas' })
      profileQuery.reload()
    } catch (error) {
      toast({ tone: 'error', title: 'Não foi possível salvar', description: getErrorMessage(error) })
    } finally {
      setSaving(false)
    }
  }

  const handlePasswordUpdate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setPasswordError(null)
    if (newPassword.length < 6) {
      setPasswordError('A nova senha deve ter pelo menos 6 caracteres.')
      return
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError('As senhas não coincidem.')
      return
    }
    setUpdatingPassword(true)
    try {
      await updatePassword(newPassword)
      setNewPassword('')
      setConfirmNewPassword('')
      toast({ tone: 'success', title: 'Senha atualizada', description: 'Use a nova senha no próximo login.' })
    } catch (error) {
      setPasswordError(getErrorMessage(error))
    } finally {
      setUpdatingPassword(false)
    }
  }

  const handleSignOut = async () => {
    setSigningOut(true)
    try {
      await signOut()
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <div className="space-y-7">
      <PageHeader
        eyebrow="Sistema"
        title="Configurações"
        description="Conta, preferências do workspace e segurança do acesso privado."
      />

      {previewMode ? (
        <Alert
          tone="warning"
          title={configured ? 'Acesso direto — sem sessão autenticada' : 'Modo visualização local'}
        >
          {configured
            ? 'As configurações de conta e preferências exigem uma sessão autenticada no Supabase. A autenticação está temporariamente desativada, então estes dados ficam indisponíveis neste modo.'
            : 'As configurações de conta e preferências ficam disponíveis após conectar o Supabase e autenticar seu usuário.'}
        </Alert>
      ) : null}

      {profileQuery.error ? (
        <Alert tone="danger" title="Erro ao carregar perfil">
          {profileQuery.error}
        </Alert>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Perfil e preferências do workspace</CardTitle>
                <CardDescription>
                  Valores padrão usados pelos agentes e módulos ao criar novos conteúdos.
                </CardDescription>
              </div>
              <SlidersHorizontal className="h-4 w-4 text-faint" aria-hidden />
            </CardHeader>
            <CardContent>
              {profileQuery.loading && user ? (
                <LoadingState label="Carregando perfil…" />
              ) : (
                <form onSubmit={handleSave} className="space-y-4" noValidate>
                  <Field label="Nome de exibição" htmlFor="settings-display-name" hint="opcional">
                    <Input
                      id="settings-display-name"
                      value={displayName}
                      onChange={(event) => setDisplayName(event.target.value)}
                      placeholder="Como você quer ser chamado"
                      disabled={previewMode || !user || saving}
                    />
                  </Field>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Idioma padrão dos conteúdos" htmlFor="settings-language">
                      <Select
                        id="settings-language"
                        value={defaultLanguage}
                        onChange={(event) => setDefaultLanguage(event.target.value)}
                        disabled={previewMode || !user || saving}
                      >
                        {languages.map((language) => (
                          <option key={language.value} value={language.value}>
                            {language.label}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Fuso horário" htmlFor="settings-timezone">
                      <Select
                        id="settings-timezone"
                        value={timezone}
                        onChange={(event) => setTimezone(event.target.value)}
                        disabled={previewMode || !user || saving}
                      >
                        {timezones.map((zone) => (
                          <option key={zone.value} value={zone.value}>
                            {zone.label}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field
                      label="Tom de voz padrão"
                      htmlFor="settings-tone"
                      hint="opcional"
                      className="sm:col-span-2"
                    >
                      <Input
                        id="settings-tone"
                        value={defaultTone}
                        onChange={(event) => setDefaultTone(event.target.value)}
                        placeholder="Ex.: direto, analítico, sem jargões"
                        disabled={previewMode || !user || saving}
                      />
                    </Field>
                  </div>
                  <div className="flex justify-end">
                    <Button type="submit" loading={saving} disabled={previewMode || !user}>
                      {!saving ? <Save className="h-4 w-4" aria-hidden /> : null}
                      Salvar preferências
                    </Button>
                  </div>
                </form>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Segurança</CardTitle>
                <CardDescription>
                  Controle de acesso da plataforma privada e proteção dos dados.
                </CardDescription>
              </div>
              <ShieldCheck className="h-4 w-4 text-faint" aria-hidden />
            </CardHeader>
            <CardContent className="space-y-4">
              <form
                onSubmit={handlePasswordUpdate}
                className="space-y-3.5 rounded-xl border border-line bg-abyss-900/40 p-4"
                noValidate
              >
                <div>
                  <p className="text-sm font-medium text-ink-soft">Alterar senha</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted">
                    Defina uma nova senha para sua conta autenticada. Mínimo de 6 caracteres.
                  </p>
                </div>
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <Field label="Nova senha" htmlFor="settings-new-password">
                    <Input
                      id="settings-new-password"
                      type="password"
                      autoComplete="new-password"
                      placeholder="••••••••"
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                      disabled={previewMode || !user || updatingPassword}
                    />
                  </Field>
                  <Field label="Confirmar nova senha" htmlFor="settings-confirm-password">
                    <Input
                      id="settings-confirm-password"
                      type="password"
                      autoComplete="new-password"
                      placeholder="••••••••"
                      value={confirmNewPassword}
                      onChange={(event) => setConfirmNewPassword(event.target.value)}
                      disabled={previewMode || !user || updatingPassword}
                    />
                  </Field>
                </div>
                {passwordError ? <p className="text-xs text-danger">{passwordError}</p> : null}
                <div className="flex justify-end">
                  <Button
                    type="submit"
                    variant="secondary"
                    size="sm"
                    loading={updatingPassword}
                    disabled={previewMode || !user}
                  >
                    {!updatingPassword ? <KeyRound className="h-3.5 w-3.5" aria-hidden /> : null}
                    Atualizar senha
                  </Button>
                </div>
              </form>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-abyss-900/40 p-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink-soft">Encerrar sessão</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted">
                    Sai deste dispositivo. Outras sessões permanecem ativas.
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleSignOut()}
                  loading={signingOut}
                  disabled={previewMode || !user}
                >
                  {!signingOut ? <LogOut className="h-3.5 w-3.5" aria-hidden /> : null}
                  Sair
                </Button>
              </div>
              <p className="text-xs leading-relaxed text-faint">
                Todos os dados são isolados por usuário com Row Level Security (RLS): cada conta só
                acessa seus próprios canais, pesquisas, projetos, roteiros e cenas.
              </p>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Conta</CardTitle>
                <CardDescription>Informações do usuário autenticado.</CardDescription>
              </div>
              <UserRound className="h-4 w-4 text-faint" aria-hidden />
            </CardHeader>
            <CardContent className="space-y-3.5">
              {user ? (
                <>
                  <div className="flex items-start gap-2.5">
                    <Mail className="mt-0.5 h-4 w-4 shrink-0 text-faint" aria-hidden />
                    <div className="min-w-0">
                      <p className="text-[10px] tracking-wide text-faint uppercase">E-mail</p>
                      <p className="truncate text-[13px] text-ink-soft">{user.email}</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-faint" aria-hidden />
                    <div className="min-w-0">
                      <p className="text-[10px] tracking-wide text-faint uppercase">Conta criada em</p>
                      <p className="text-[13px] text-ink-soft">{formatDate(user.created_at)}</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-faint" aria-hidden />
                    <div className="min-w-0">
                      <p className="text-[10px] tracking-wide text-faint uppercase">Último acesso</p>
                      <p className="text-[13px] text-ink-soft">
                        {formatDateTime(user.last_sign_in_at)}
                      </p>
                    </div>
                  </div>
                  <div className="border-t border-line/70 pt-3">
                    <p className="text-[10px] tracking-wide text-faint uppercase">ID do usuário</p>
                    <p className="mt-1 font-mono text-[11px] break-all text-muted">{user.id}</p>
                  </div>
                  <Badge tone="success">Autenticação Supabase ativa</Badge>
                </>
              ) : (
                <div className="space-y-3">
                  <p className="text-[13px] leading-relaxed text-muted">
                    Nenhum usuário autenticado neste navegador.
                  </p>
                  <Badge tone={configured ? 'warning' : 'neutral'}>
                    {configured ? 'Sem sessão autenticada' : 'Supabase não configurado'}
                  </Badge>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Sobre</CardTitle>
                <CardDescription>Informações desta versão da plataforma.</CardDescription>
              </div>
              <Info className="h-4 w-4 text-faint" aria-hidden />
            </CardHeader>
            <CardContent className="space-y-3 text-[13px]">
              <div className="flex items-center justify-between">
                <span className="text-muted">Aplicação</span>
                <span className="text-ink-soft">{APP_NAME}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">Versão</span>
                <span className="font-mono text-xs text-ink-soft">v{APP_VERSION}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">Estágio</span>
                <Badge tone="brand">{APP_PHASE}</Badge>
              </div>
              <p className="border-t border-line/70 pt-3 text-xs leading-relaxed text-faint">
                Plataforma privada, de uso pessoal, para inteligência de mercado e produção
                estratégica de conteúdo no YouTube.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
