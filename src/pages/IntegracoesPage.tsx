import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  BarChart3,
  BrainCircuit,
  CheckCircle2,
  Eye,
  EyeOff,
  Flame,
  KeyRound,
  Lock,
  MonitorPlay,
  RefreshCw,
  Save,
  Trash2,
  XCircle,
} from 'lucide-react'
import { Alert } from '@/components/ui/Alert'
import { Badge, type BadgeTone } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Checkbox, Field, Input, Select } from '@/components/ui/Field'
import { ConfirmDialog } from '@/components/ui/Modal'
import { PageHeader } from '@/components/ui/PageHeader'
import { Skeleton } from '@/components/ui/Skeleton'
import { useToast } from '@/components/ui/useToast'
import { useAuth } from '@/hooks/useAuth'
import { useQuery } from '@/hooks/useQuery'
import { deepseekModels, providerMeta } from '@/lib/labels'
import { cn, formatDateTime, getErrorMessage } from '@/lib/utils'
import {
  deleteIntegrationKey,
  saveIntegrationKey,
  testIntegrationKey,
  type YouTubeAnalyticsField,
} from '@/services/integrations/keys'
import { fetchIntegrationStatus } from '@/services/integrations/status'
import {
  disconnectYouTubeAnalytics,
  startYouTubeOAuth,
  testYouTubeAnalytics,
} from '@/services/integrations/youtubeOAuth'
import { listIntegrationConfigs, upsertIntegrationConfig } from '@/services/supabase/integrations'
import type {
  IntegrationConfig,
  IntegrationStatusResponse,
  KeySource,
  KeyTestResult,
  KeyTestStatus,
} from '@/types/domain'

const FIRECRAWL_ACCOUNTS = 6
type KeyAction = 'save' | 'test' | 'delete'
type OAuthAction = 'start' | 'test' | 'disconnect'

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  access_denied: 'A autorização foi cancelada na tela do Google.',
  invalid_state: 'O state OAuth era inválido ou expirou. Inicie a conexão novamente.',
  missing_code: 'O Google não retornou o código de autorização.',
  not_configured: 'As credenciais OAuth do Google não estão configuradas corretamente no servidor.',
  token_exchange_failed: 'Não foi possível trocar o código de autorização por tokens no Google.',
  missing_refresh_token:
    'O Google não retornou um refresh token. Verifique a configuração do cliente OAuth e tente novamente.',
  save_failed: 'Não foi possível salvar as credenciais no servidor.',
  server_unavailable: 'Armazenamento seguro indisponível no servidor.',
  authorization_failed: 'A autorização no Google falhou ou foi revogada.',
  channel_not_found: 'A conta Google autorizada não possui um canal do YouTube vinculado.',
  channel_lookup_failed:
    'Não foi possível consultar os dados do canal na YouTube Data API v3. Verifique se a API está habilitada no Google Cloud.',
  channel_save_failed:
    'O canal foi autorizado, mas não foi possível salvá-lo em Meus Canais. Tente conectar novamente.',
  callback_failed: 'Erro interno ao concluir a autorização do YouTube.',
}

function oauthErrorMessage(reason: string | null): string {
  return (
    (reason && OAUTH_ERROR_MESSAGES[reason]) ||
    'Falha ao conectar o canal do YouTube. Tente novamente.'
  )
}

const ANALYTICS_FIELDS: Array<{
  field: YouTubeAnalyticsField
  statusKey: 'clientId' | 'clientSecret' | 'refreshToken'
  label: string
  placeholder: string
  envName: string
}> = [
  {
    field: 'client_id',
    statusKey: 'clientId',
    label: 'OAuth Client ID',
    placeholder: 'xxxxxxxx.apps.googleusercontent.com',
    envName: 'YOUTUBE_OAUTH_CLIENT_ID',
  },
  {
    field: 'client_secret',
    statusKey: 'clientSecret',
    label: 'OAuth Client Secret',
    placeholder: 'GOCSPX-...',
    envName: 'YOUTUBE_OAUTH_CLIENT_SECRET',
  },
  {
    field: 'refresh_token',
    statusKey: 'refreshToken',
    label: 'OAuth Refresh Token',
    placeholder: '1//...',
    envName: 'YOUTUBE_OAUTH_REFRESH_TOKEN',
  },
]

const testTone: Record<KeyTestStatus, BadgeTone> = {
  ok: 'success',
  invalid: 'danger',
  credit_exhausted: 'warning',
  rate_limited: 'warning',
  unavailable: 'warning',
  not_configured: 'neutral',
  configuration_error: 'warning',
}

const testLabel: Record<KeyTestStatus, string> = {
  ok: 'Conectada',
  invalid: 'Chave inválida',
  credit_exhausted: 'Sem créditos',
  rate_limited: 'Limite atingido',
  unavailable: 'Indisponível',
  not_configured: 'Não configurada',
  configuration_error: 'Erro de configuração',
}

const resultContainer: Record<BadgeTone, string> = {
  success: 'border-success/25 bg-success/[0.07] text-success-ink',
  danger: 'border-danger/25 bg-danger/[0.08] text-danger-ink',
  warning: 'border-warning/25 bg-warning/[0.07] text-warning-ink',
  brand: 'border-brand-400/25 bg-brand-500/[0.07] text-brand-100',
  neutral: 'border-line-strong bg-overlay-1 text-muted',
}

const quickMessages: Record<KeyTestStatus, string> = {
  ok: 'Conexão estabelecida',
  invalid: 'Chave recusada pelo provedor',
  credit_exhausted: 'Conta sem créditos disponíveis',
  rate_limited: 'Limite de requisições atingido',
  unavailable: 'Provedor indisponível no momento',
  not_configured: 'Nenhuma chave configurada',
  configuration_error: 'Endpoint ou configuração inválida (sem rotação de chaves)',
}

export function IntegracoesPage() {
  const { configured, previewMode, user } = useAuth()
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()

  const [status, setStatus] = useState<IntegrationStatusResponse | null>(null)
  const [statusError, setStatusError] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)

  const checkStatus = useCallback(async () => {
    if (previewMode || !configured) {
      setStatus(null)
      return
    }
    setChecking(true)
    setStatusError(null)
    try {
      const result = await fetchIntegrationStatus()
      setStatus(result)
    } catch (error) {
      setStatus(null)
      setStatusError(getErrorMessage(error))
    } finally {
      setChecking(false)
    }
  }, [configured, previewMode])

  useEffect(() => {
    void checkStatus()
  }, [checkStatus])

  const [oauthNotice, setOauthNotice] = useState<{
    tone: 'success' | 'warning' | 'danger'
    title: string
    message: string
  } | null>(null)

  useEffect(() => {
    const result = searchParams.get('youtube')
    if (!result) return
    if (result === 'connected') {
      if (searchParams.get('check') === 'ok') {
        setOauthNotice({
          tone: 'success',
          title: 'Canal do YouTube conectado',
          message: 'Autorização concluída e consulta de teste à YouTube Analytics API realizada com sucesso.',
        })
      } else {
        setOauthNotice({
          tone: 'warning',
          title: 'Canal conectado com alerta',
          message:
            'A autorização foi salva, mas a consulta de teste falhou. Verifique se a YouTube Analytics API está habilitada no Google Cloud e use "Testar consulta".',
        })
      }
    } else {
      setOauthNotice({
        tone: 'danger',
        title: 'Não foi possível conectar o canal do YouTube',
        message: oauthErrorMessage(searchParams.get('reason')),
      })
    }
    const next = new URLSearchParams(searchParams)
    next.delete('youtube')
    next.delete('reason')
    next.delete('check')
    setSearchParams(next, { replace: true })
    void checkStatus()
  }, [searchParams, setSearchParams, checkStatus])

  const configsQuery = useQuery<IntegrationConfig[]>(
    () => (previewMode ? Promise.resolve([]) : listIntegrationConfigs()),
    [previewMode],
  )
  const configs = configsQuery.data ?? []
  const deepseekConfig = configs.find((config) => config.provider === 'deepseek')

  const [deepseekEnabled, setDeepseekEnabled] = useState(true)
  const [deepseekModel, setDeepseekModel] = useState('deepseek-chat')
  const [savingConfig, setSavingConfig] = useState(false)

  useEffect(() => {
    if (deepseekConfig) {
      setDeepseekEnabled(deepseekConfig.is_enabled)
      setDeepseekModel(deepseekConfig.model ?? 'deepseek-chat')
    }
  }, [deepseekConfig])

  const handleSaveDeepSeekPreferences = async () => {
    setSavingConfig(true)
    try {
      await upsertIntegrationConfig('deepseek', {
        is_enabled: deepseekEnabled,
        model: deepseekModel,
      })
      toast({ tone: 'success', title: 'Preferências salvas', description: 'Provedor DeepSeek atualizado.' })
      configsQuery.reload()
    } catch (error) {
      toast({ tone: 'error', title: 'Não foi possível salvar', description: getErrorMessage(error) })
    } finally {
      setSavingConfig(false)
    }
  }

  // ---------------------------------------------------------------------------
  // DeepSeek
  // ---------------------------------------------------------------------------
  const [deepseekInput, setDeepseekInput] = useState('')
  const [deepseekBusy, setDeepseekBusy] = useState<KeyAction | null>(null)
  const [deepseekTest, setDeepseekTest] = useState<KeyTestResult | null>(null)

  const deepseekStatus = status?.providers.deepseek
  const deepseekSource = deepseekStatus?.source ?? null

  const handleDeepSeekSave = async () => {
    const value = deepseekInput.trim()
    if (!value) {
      toast({ tone: 'error', title: 'Informe a API Key da DeepSeek.' })
      return
    }
    setDeepseekBusy('save')
    try {
      await saveIntegrationKey({ provider: 'deepseek', value })
      setDeepseekInput('')
      setDeepseekTest(null)
      await checkStatus()
      const tested = await testIntegrationKey({ provider: 'deepseek' })
      setDeepseekTest(tested.result)
      if (tested.result.status === 'ok') {
        toast({ tone: 'success', title: 'Chave DeepSeek salva', description: 'Conexão testada com sucesso.' })
      } else {
        toast({ tone: 'error', title: 'Chave salva, mas o teste falhou', description: tested.result.message })
      }
    } catch (error) {
      toast({ tone: 'error', title: 'Não foi possível salvar a chave', description: getErrorMessage(error) })
    } finally {
      setDeepseekBusy(null)
    }
  }

  const handleDeepSeekTest = async () => {
    setDeepseekBusy('test')
    try {
      const value = deepseekInput.trim()
      const tested = await testIntegrationKey(
        value ? { provider: 'deepseek', value } : { provider: 'deepseek' },
      )
      setDeepseekTest(tested.result)
      if (tested.result.status === 'not_configured') {
        toast({ tone: 'info', title: 'Nenhuma chave configurada', description: 'Insira e salve uma API Key para testar.' })
      }
    } catch (error) {
      toast({ tone: 'error', title: 'Não foi possível testar a conexão', description: getErrorMessage(error) })
    } finally {
      setDeepseekBusy(null)
    }
  }

  const handleDeepSeekDelete = async () => {
    setDeepseekBusy('delete')
    try {
      await deleteIntegrationKey({ provider: 'deepseek' })
      setDeepseekTest(null)
      setDeepseekInput('')
      await checkStatus()
      toast({ tone: 'success', title: 'Chave DeepSeek removida do painel' })
    } catch (error) {
      toast({ tone: 'error', title: 'Não foi possível remover a chave', description: getErrorMessage(error) })
    } finally {
      setDeepseekBusy(null)
    }
  }

  // ---------------------------------------------------------------------------
  // Firecrawl (6 contas)
  // ---------------------------------------------------------------------------
  const [firecrawlInputs, setFirecrawlInputs] = useState<Record<number, string>>({})
  const [firecrawlBusy, setFirecrawlBusy] = useState<Record<number, KeyAction | null>>({})
  const [firecrawlTests, setFirecrawlTests] = useState<Record<number, KeyTestResult | null>>({})

  const firecrawlKeys = Array.from({ length: FIRECRAWL_ACCOUNTS }, (_, position) => {
    const index = position + 1
    const found = status?.providers.firecrawl.keys.find((key) => key.index === index)
    return found ?? { index, configured: false, source: null as KeySource }
  })
  const firecrawlConfiguredCount = firecrawlKeys.filter((key) => key.configured).length

  const setBusyFor = (index: number, value: KeyAction | null) => {
    setFirecrawlBusy((previous) => ({ ...previous, [index]: value }))
  }

  const handleFirecrawlSave = async (index: number) => {
    const value = (firecrawlInputs[index] ?? '').trim()
    if (!value) {
      toast({ tone: 'error', title: `Informe a chave da conta ${index} do Firecrawl.` })
      return
    }
    setBusyFor(index, 'save')
    try {
      await saveIntegrationKey({ provider: 'firecrawl', index, value })
      setFirecrawlInputs((previous) => ({ ...previous, [index]: '' }))
      setFirecrawlTests((previous) => ({ ...previous, [index]: null }))
      await checkStatus()
      const tested = await testIntegrationKey({ provider: 'firecrawl', index })
      setFirecrawlTests((previous) => ({ ...previous, [index]: tested.result }))
      if (tested.result.status === 'ok') {
        toast({ tone: 'success', title: `Conta ${index} salva e testada`, description: tested.result.message })
      } else {
        toast({
          tone: 'error',
          title: `Conta ${index} salva, mas o teste falhou`,
          description: tested.result.message,
        })
      }
    } catch (error) {
      toast({
        tone: 'error',
        title: `Não foi possível salvar a conta ${index}`,
        description: getErrorMessage(error),
      })
    } finally {
      setBusyFor(index, null)
    }
  }

  const handleFirecrawlTest = async (index: number) => {
    setBusyFor(index, 'test')
    try {
      const value = (firecrawlInputs[index] ?? '').trim()
      const tested = await testIntegrationKey(
        value ? { provider: 'firecrawl', index, value } : { provider: 'firecrawl', index },
      )
      setFirecrawlTests((previous) => ({ ...previous, [index]: tested.result }))
    } catch (error) {
      toast({
        tone: 'error',
        title: `Não foi possível testar a conta ${index}`,
        description: getErrorMessage(error),
      })
    } finally {
      setBusyFor(index, null)
    }
  }

  const handleFirecrawlDelete = async (index: number) => {
    setBusyFor(index, 'delete')
    try {
      await deleteIntegrationKey({ provider: 'firecrawl', index })
      setFirecrawlTests((previous) => ({ ...previous, [index]: null }))
      setFirecrawlInputs((previous) => ({ ...previous, [index]: '' }))
      await checkStatus()
      toast({ tone: 'success', title: `Chave da conta ${index} removida do painel` })
    } catch (error) {
      toast({
        tone: 'error',
        title: `Não foi possível remover a conta ${index}`,
        description: getErrorMessage(error),
      })
    } finally {
      setBusyFor(index, null)
    }
  }

  // ---------------------------------------------------------------------------
  // YouTube Data API v3
  // ---------------------------------------------------------------------------
  const [youtubeInput, setYoutubeInput] = useState('')
  const [youtubeBusy, setYoutubeBusy] = useState<KeyAction | null>(null)
  const [youtubeTest, setYoutubeTest] = useState<KeyTestResult | null>(null)

  const youtubeStatus = status?.providers.youtube_data
  const youtubeSource = youtubeStatus?.source ?? null

  const handleYouTubeSave = async () => {
    const value = youtubeInput.trim()
    if (!value) {
      toast({ tone: 'error', title: 'Informe a chave da YouTube Data API v3.' })
      return
    }
    setYoutubeBusy('save')
    try {
      await saveIntegrationKey({ provider: 'youtube_data', value })
      setYoutubeInput('')
      setYoutubeTest(null)
      await checkStatus()
      const tested = await testIntegrationKey({ provider: 'youtube_data' })
      setYoutubeTest(tested.result)
      if (tested.result.status === 'ok') {
        toast({
          tone: 'success',
          title: 'Chave da YouTube Data API salva e testada',
          description: 'Conexão estabelecida com a YouTube Data API v3.',
        })
      } else {
        toast({
          tone: 'error',
          title: 'Chave salva, mas o teste falhou',
          description: tested.result.message,
        })
      }
    } catch (error) {
      toast({
        tone: 'error',
        title: 'Não foi possível salvar a chave da YouTube Data API',
        description: getErrorMessage(error),
      })
    } finally {
      setYoutubeBusy(null)
    }
  }

  const handleYouTubeTest = async () => {
    setYoutubeBusy('test')
    try {
      const value = youtubeInput.trim()
      const tested = await testIntegrationKey(
        value ? { provider: 'youtube_data', value } : { provider: 'youtube_data' },
      )
      setYoutubeTest(tested.result)
      if (tested.result.status === 'not_configured') {
        toast({
          tone: 'info',
          title: 'Nenhuma chave configurada',
          description: 'Insira e salve uma chave da YouTube Data API para testar.',
        })
      }
    } catch (error) {
      toast({
        tone: 'error',
        title: 'Não foi possível testar a YouTube Data API',
        description: getErrorMessage(error),
      })
    } finally {
      setYoutubeBusy(null)
    }
  }

  const handleYouTubeDelete = async () => {
    setYoutubeBusy('delete')
    try {
      await deleteIntegrationKey({ provider: 'youtube_data' })
      setYoutubeTest(null)
      setYoutubeInput('')
      await checkStatus()
      toast({ tone: 'success', title: 'Chave da YouTube Data API removida do painel' })
    } catch (error) {
      toast({
        tone: 'error',
        title: 'Não foi possível remover a chave da YouTube Data API',
        description: getErrorMessage(error),
      })
    } finally {
      setYoutubeBusy(null)
    }
  }

  // ---------------------------------------------------------------------------
  // YouTube Analytics API (OAuth 2.0)
  // ---------------------------------------------------------------------------
  const [analyticsInputs, setAnalyticsInputs] = useState<
    Partial<Record<YouTubeAnalyticsField, string>>
  >({})
  const [analyticsBusy, setAnalyticsBusy] = useState<
    Partial<Record<YouTubeAnalyticsField, KeyAction | null>>
  >({})

  const analyticsStatus = status?.providers.youtube_analytics

  const handleAnalyticsSave = async (field: YouTubeAnalyticsField) => {
    const value = (analyticsInputs[field] ?? '').trim()
    if (!value) {
      toast({ tone: 'error', title: 'Informe o valor da credencial OAuth.' })
      return
    }
    setAnalyticsBusy((previous) => ({ ...previous, [field]: 'save' }))
    try {
      await saveIntegrationKey({ provider: 'youtube_analytics', field, value })
      setAnalyticsInputs((previous) => ({ ...previous, [field]: '' }))
      await checkStatus()
      toast({
        tone: 'success',
        title: 'Credencial OAuth armazenada',
        description: 'Salva com segurança no Supabase Vault para uso futuro.',
      })
    } catch (error) {
      toast({
        tone: 'error',
        title: 'Não foi possível salvar a credencial OAuth',
        description: getErrorMessage(error),
      })
    } finally {
      setAnalyticsBusy((previous) => ({ ...previous, [field]: null }))
    }
  }

  const handleAnalyticsDelete = async (field: YouTubeAnalyticsField) => {
    setAnalyticsBusy((previous) => ({ ...previous, [field]: 'delete' }))
    try {
      await deleteIntegrationKey({ provider: 'youtube_analytics', field })
      setAnalyticsInputs((previous) => ({ ...previous, [field]: '' }))
      await checkStatus()
      toast({ tone: 'success', title: 'Credencial OAuth removida do painel' })
    } catch (error) {
      toast({
        tone: 'error',
        title: 'Não foi possível remover a credencial OAuth',
        description: getErrorMessage(error),
      })
    } finally {
      setAnalyticsBusy((previous) => ({ ...previous, [field]: null }))
    }
  }

  const [oauthBusy, setOauthBusy] = useState<OAuthAction | null>(null)
  const [analyticsTest, setAnalyticsTest] = useState<KeyTestResult | null>(null)
  const [disconnectOpen, setDisconnectOpen] = useState(false)

  const analyticsConnection = analyticsStatus?.connection ?? {
    connected: false,
    channelId: null,
    channelTitle: null,
    channelThumbnailUrl: null,
    connectedAt: null,
    lastCheckedAt: null,
    lastCheckOk: null,
    lastCheckMessage: null,
  }

  const handleYouTubeConnect = async () => {
    setOauthBusy('start')
    setOauthNotice(null)
    try {
      const { authUrl } = await startYouTubeOAuth(window.location.origin)
      window.location.assign(authUrl)
    } catch (error) {
      setOauthBusy(null)
      toast({
        tone: 'error',
        title: 'Não foi possível iniciar a conexão com o YouTube',
        description: getErrorMessage(error),
      })
    }
  }

  const handleYouTubeAnalyticsTest = async () => {
    setOauthBusy('test')
    try {
      const { result } = await testYouTubeAnalytics()
      setAnalyticsTest(result)
      await checkStatus()
      if (result.status === 'ok') {
        toast({ tone: 'success', title: 'Consulta à YouTube Analytics API concluída' })
      } else {
        toast({
          tone: 'error',
          title: 'A consulta à YouTube Analytics API falhou',
          description: result.message,
        })
      }
    } catch (error) {
      toast({
        tone: 'error',
        title: 'Não foi possível testar a YouTube Analytics API',
        description: getErrorMessage(error),
      })
    } finally {
      setOauthBusy(null)
    }
  }

  const handleYouTubeDisconnect = async () => {
    setOauthBusy('disconnect')
    try {
      await disconnectYouTubeAnalytics()
      setAnalyticsTest(null)
      setOauthNotice(null)
      await checkStatus()
      setDisconnectOpen(false)
      toast({
        tone: 'success',
        title: 'Canal do YouTube desconectado',
        description: 'Refresh token removido do Vault e autorização revogada.',
      })
    } catch (error) {
      toast({
        tone: 'error',
        title: 'Não foi possível desconectar o canal',
        description: getErrorMessage(error),
      })
    } finally {
      setOauthBusy(null)
    }
  }

  const statusUnknown = !status

  return (
    <div className="space-y-7">
      <PageHeader
        eyebrow="Sistema"
        title="Integrações"
        description="DeepSeek como inteligência principal, Firecrawl com seis contas em rotação automática e YouTube (Data API v3 e Analytics via OAuth 2.0). As chaves e tokens ficam armazenados no servidor (Supabase Vault) e nunca são devolvidos ao navegador."
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void checkStatus()}
            loading={checking}
            disabled={previewMode}
          >
            {!checking ? <RefreshCw className="h-3.5 w-3.5" aria-hidden /> : null}
            Verificar integrações
          </Button>
        }
      />

      {oauthNotice ? (
        <Alert tone={oauthNotice.tone} title={oauthNotice.title}>
          {oauthNotice.message}
        </Alert>
      ) : null}

      {statusError ? (
        <Alert tone="danger" title="Não foi possível verificar as integrações">
          {statusError}
        </Alert>
      ) : null}

      {status && status.vaultAvailable === false ? (
        <Alert tone="warning" title="Supabase Vault indisponível">
          Aplique as migrações de segredos do Vault
          (<code className="text-xs">20261217000002_integration_secrets.sql</code> e{' '}
          <code className="text-xs">20261217000003_youtube_secrets.sql</code>) para habilitar o
          armazenamento seguro de todas as chaves pelo painel. Enquanto isso, apenas chaves
          definidas via secrets do ambiente são reconhecidas.
        </Alert>
      ) : null}

      <Alert tone="info" title="Chaves protegidas no servidor">
        O valor digitado é enviado uma única vez ao servidor e gravado criptografado no Supabase
        Vault. Depois de salvo, ele nunca retorna ao navegador — a interface mostra apenas status,
        origem e resultado dos testes de conexão.
      </Alert>

      {/* ------------------------------------------------------------------- */}
      {/* DeepSeek                                                            */}
      {/* ------------------------------------------------------------------- */}
      <Card>
        <CardHeader>
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-brand-400/20 bg-brand-500/10 text-brand-300">
              <BrainCircuit className="h-5 w-5" aria-hidden />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle>{providerMeta.deepseek.name}</CardTitle>
                <KeyStatusBadge
                  configured={deepseekStatus?.configured ?? false}
                  source={deepseekSource}
                  unknown={statusUnknown && !checking}
                  pending={checking && statusUnknown}
                />
              </div>
              <CardDescription>{providerMeta.deepseek.role}</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="rounded-xl border border-line bg-abyss-900/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-sm font-medium text-ink-soft">
                <KeyRound className="h-4 w-4 text-brand-300" aria-hidden />
                API Key
              </p>
              {deepseekStatus?.model ? (
                <span className="text-[11px] text-faint">
                  Modelo padrão do servidor:{' '}
                  <span className="font-mono">{deepseekStatus.model}</span>
                </span>
              ) : null}
            </div>

            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <SecretInput
                  id="deepseek-api-key"
                  ariaLabel="API Key da DeepSeek"
                  value={deepseekInput}
                  onChange={setDeepseekInput}
                  placeholder={
                    deepseekStatus?.configured
                      ? '•••••••• (chave já configurada no servidor)'
                      : 'sk-...'
                  }
                  disabled={previewMode || deepseekBusy !== null}
                />
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  onClick={() => void handleDeepSeekSave()}
                  loading={deepseekBusy === 'save'}
                  disabled={previewMode || (deepseekBusy !== null && deepseekBusy !== 'save')}
                >
                  <Save className="h-3.5 w-3.5" aria-hidden />
                  Salvar chave
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleDeepSeekTest()}
                  loading={deepseekBusy === 'test'}
                  disabled={previewMode || (deepseekBusy !== null && deepseekBusy !== 'test')}
                >
                  Testar conexão
                </Button>
                {deepseekSource === 'vault' ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => void handleDeepSeekDelete()}
                    loading={deepseekBusy === 'delete'}
                    disabled={previewMode || deepseekBusy !== null}
                    className="text-faint hover:bg-danger/10 hover:text-danger"
                    aria-label="Remover chave DeepSeek salva no painel"
                    title="Remover chave salva no painel"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </Button>
                ) : null}
              </div>
            </div>

            <p className="mt-2 text-[11px] leading-relaxed text-faint">
              {deepseekSource === 'env'
                ? 'Chave atual definida em DEEPSEEK_API_KEY (ambiente do servidor). Ao salvar uma chave aqui, ela passa a ter prioridade.'
                : 'O teste usa GET /models da DeepSeek e não consome tokens. Sem valor digitado, testa a chave já salva.'}
            </p>

            {deepseekTest ? <TestResultLine result={deepseekTest} className="mt-3" /> : null}
          </div>

          <div className="border-t border-line/70 pt-4">
            <p className="mb-3 text-xs font-medium text-ink-soft">Preferências do workspace</p>
            {configsQuery.loading ? (
              <div className="space-y-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Modelo padrão" htmlFor="deepseek-model">
                    <Select
                      id="deepseek-model"
                      value={deepseekModel}
                      onChange={(event) => setDeepseekModel(event.target.value)}
                      disabled={previewMode || savingConfig}
                    >
                      {deepseekModels.map((model) => (
                        <option key={model.value} value={model.value}>
                          {model.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <div className="flex items-end">
                    <Checkbox
                      className="w-full"
                      checked={deepseekEnabled}
                      onChange={(event) => setDeepseekEnabled(event.target.checked)}
                      disabled={previewMode || savingConfig}
                      label="Agentes habilitados"
                      description="Permite o uso dos agentes DeepSeek."
                    />
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-[11px] text-faint">
                    {deepseekConfig?.model || deepseekConfig?.is_enabled !== undefined
                      ? `Última preferência salva: ${deepseekConfig?.model ?? 'deepseek-chat'} · ${
                          deepseekConfig?.is_enabled ? 'habilitado' : 'desabilitado'
                        }`
                      : 'Nenhuma preferência salva ainda — os padrões do ambiente serão usados.'}
                  </p>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleSaveDeepSeekPreferences()}
                    loading={savingConfig}
                    disabled={previewMode || configsQuery.loading}
                  >
                    {!savingConfig ? <Save className="h-3.5 w-3.5" aria-hidden /> : null}
                    Salvar preferências
                  </Button>
                </div>
              </>
            )}
          </div>
        </CardContent>
      </Card>

      {/* ------------------------------------------------------------------- */}
      {/* Firecrawl                                                           */}
      {/* ------------------------------------------------------------------- */}
      <Card>
        <CardHeader>
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-brand-400/20 bg-brand-500/10 text-brand-300">
              <Flame className="h-5 w-5" aria-hidden />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle>{providerMeta.firecrawl.name}</CardTitle>
                <Badge
                  tone={
                    checking && statusUnknown
                      ? 'neutral'
                      : statusUnknown
                        ? 'neutral'
                        : firecrawlConfiguredCount > 0
                          ? firecrawlConfiguredCount === FIRECRAWL_ACCOUNTS
                            ? 'success'
                            : 'brand'
                          : 'neutral'
                  }
                >
                  {checking && statusUnknown
                    ? 'Verificando…'
                    : statusUnknown
                      ? 'Não verificado'
                      : `${firecrawlConfiguredCount} de ${FIRECRAWL_ACCOUNTS} contas configuradas`}
                </Badge>
              </div>
              <CardDescription>
                {providerMeta.firecrawl.role} Se uma conta ficar sem créditos, atingir o limite de
                requisições ou ficar indisponível, a próxima conta disponível é usada
                automaticamente. Chaves inválidas entram em cooldown e não são repetidas em loop;
                cada falha fica registrada no histórico de operações.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {firecrawlKeys.map((keyInfo) => {
            const index = keyInfo.index
            const busy = firecrawlBusy[index] ?? null
            const result = firecrawlTests[index] ?? null
            return (
              <div key={index} className="rounded-xl border border-line bg-abyss-900/40 p-4">
                <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
                  <div className="flex w-full items-center gap-2.5 xl:w-[180px] xl:shrink-0">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line-strong bg-abyss-850 font-mono text-xs font-semibold text-brand-200">
                      {index}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-ink-soft">Conta {index}</p>
                      <div className="mt-1">
                        <KeyStatusBadge
                          configured={keyInfo.configured}
                          source={keyInfo.source}
                          unknown={statusUnknown && !checking}
                          pending={checking && statusUnknown}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <SecretInput
                        id={`firecrawl-key-${index}`}
                        ariaLabel={`Chave Firecrawl da conta ${index}`}
                        value={firecrawlInputs[index] ?? ''}
                        onChange={(value) =>
                          setFirecrawlInputs((previous) => ({ ...previous, [index]: value }))
                        }
                        placeholder={
                          keyInfo.configured
                            ? '•••••••• (chave já configurada no servidor)'
                            : `Insira a chave da conta ${index}`
                        }
                        disabled={previewMode || busy !== null}
                      />
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        onClick={() => void handleFirecrawlSave(index)}
                        loading={busy === 'save'}
                        disabled={previewMode || (busy !== null && busy !== 'save')}
                      >
                        Salvar
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleFirecrawlTest(index)}
                        loading={busy === 'test'}
                        disabled={previewMode || (busy !== null && busy !== 'test')}
                      >
                        Testar
                      </Button>
                      {keyInfo.source === 'vault' ? (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => void handleFirecrawlDelete(index)}
                          loading={busy === 'delete'}
                          disabled={previewMode || busy !== null}
                          className="text-faint hover:bg-danger/10 hover:text-danger"
                          aria-label={`Remover chave da conta ${index} salva no painel`}
                          title="Remover chave salva no painel"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden />
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </div>

                {keyInfo.source === 'env' ? (
                  <p className="mt-2 text-[11px] leading-relaxed text-faint">
                    Chave atual definida em FIRECRAWL_API_KEY_{index} (ambiente do servidor). Ao
                    salvar uma chave aqui, ela passa a ter prioridade.
                  </p>
                ) : null}

                {result ? <TestResultLine result={result} className="mt-3" /> : null}
              </div>
            )
          })}
        </CardContent>
      </Card>

      {/* ------------------------------------------------------------------- */}
      {/* YouTube Data API v3                                                 */}
      {/* ------------------------------------------------------------------- */}
      <Card>
        <CardHeader>
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-brand-400/20 bg-brand-500/10 text-brand-300">
              <MonitorPlay className="h-5 w-5" aria-hidden />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle>{providerMeta.youtube_data.name}</CardTitle>
                <KeyStatusBadge
                  configured={youtubeStatus?.configured ?? false}
                  source={youtubeSource}
                  unknown={statusUnknown && !checking}
                  pending={checking && statusUnknown}
                />
              </div>
              <CardDescription>{providerMeta.youtube_data.role}</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="rounded-xl border border-line bg-abyss-900/40 p-4">
            <p className="flex items-center gap-2 text-sm font-medium text-ink-soft">
              <KeyRound className="h-4 w-4 text-brand-300" aria-hidden />
              API Key
            </p>

            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <SecretInput
                  id="youtube-api-key"
                  ariaLabel="Chave da YouTube Data API v3"
                  value={youtubeInput}
                  onChange={setYoutubeInput}
                  placeholder={
                    youtubeStatus?.configured
                      ? '•••••••• (chave já configurada no servidor)'
                      : 'AIza...'
                  }
                  disabled={previewMode || youtubeBusy !== null}
                />
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  onClick={() => void handleYouTubeSave()}
                  loading={youtubeBusy === 'save'}
                  disabled={previewMode || (youtubeBusy !== null && youtubeBusy !== 'save')}
                >
                  <Save className="h-3.5 w-3.5" aria-hidden />
                  Salvar chave
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleYouTubeTest()}
                  loading={youtubeBusy === 'test'}
                  disabled={previewMode || (youtubeBusy !== null && youtubeBusy !== 'test')}
                >
                  Testar conexão
                </Button>
                {youtubeSource === 'vault' ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => void handleYouTubeDelete()}
                    loading={youtubeBusy === 'delete'}
                    disabled={previewMode || youtubeBusy !== null}
                    className="text-faint hover:bg-danger/10 hover:text-danger"
                    aria-label="Remover chave da YouTube Data API salva no painel"
                    title="Remover chave salva no painel"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </Button>
                ) : null}
              </div>
            </div>

            <p className="mt-2 text-[11px] leading-relaxed text-faint">
              {youtubeSource === 'env'
                ? 'Chave atual definida em YOUTUBE_API_KEY (ambiente do servidor). Ao salvar uma chave aqui, ela passa a ter prioridade.'
                : 'O teste faz uma chamada real à YouTube Data API v3 (videoCategories, 1 unidade de cota). Sem valor digitado, testa a chave já salva.'}
            </p>

            {youtubeTest ? <TestResultLine result={youtubeTest} className="mt-3" /> : null}
          </div>
        </CardContent>
      </Card>

      {/* ------------------------------------------------------------------- */}
      {/* YouTube Analytics API — OAuth 2.0                                    */}
      {/* ------------------------------------------------------------------- */}
      <Card>
        <CardHeader>
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-brand-400/20 bg-brand-500/10 text-brand-300">
              <BarChart3 className="h-5 w-5" aria-hidden />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle>{providerMeta.youtube_analytics.name}</CardTitle>
                <Badge tone="brand">OAuth 2.0</Badge>
                {analyticsConnection.connected ? (
                  <Badge tone="success">Conectado</Badge>
                ) : (
                  <Badge tone="neutral">Não conectado</Badge>
                )}
              </div>
              <CardDescription>
                {providerMeta.youtube_analytics.role} Conecte seu canal para autorizar a leitura de
                métricas com o escopo <code className="text-[11px]">yt-analytics.readonly</code> e{' '}
                <code className="text-[11px]">youtube.readonly</code> (identificação do canal).
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {analyticsConnection.connected ? (
            <div className="rounded-xl border border-success/25 bg-success/[0.06] p-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex min-w-0 items-start gap-3">
                  {analyticsConnection.channelThumbnailUrl ? (
                    <img
                      src={analyticsConnection.channelThumbnailUrl}
                      alt=""
                      className="h-11 w-11 shrink-0 rounded-xl border border-line object-cover"
                    />
                  ) : (
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line-strong bg-abyss-850 text-brand-300">
                      <MonitorPlay className="h-5 w-5" aria-hidden />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-ink">
                        {analyticsConnection.channelTitle ?? 'Canal autorizado'}
                      </p>
                      <Badge tone="success">Conectado</Badge>
                    </div>
                    {analyticsConnection.channelId ? (
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {analyticsConnection.channelId}
                      </p>
                    ) : null}
                    <p className="mt-1 text-xs leading-relaxed text-muted">
                      Conectado em {formatDateTime(analyticsConnection.connectedAt)}
                      {analyticsConnection.lastCheckedAt
                        ? ` · Última verificação: ${formatDateTime(analyticsConnection.lastCheckedAt)}`
                        : ''}
                    </p>
                    {analyticsConnection.lastCheckMessage ? (
                      <p className="mt-1 text-xs leading-relaxed text-muted">
                        {analyticsConnection.lastCheckOk === false
                          ? 'Última verificação falhou: '
                          : 'Última verificação: '}
                        {analyticsConnection.lastCheckMessage}
                      </p>
                    ) : null}
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleYouTubeAnalyticsTest()}
                    loading={oauthBusy === 'test'}
                    disabled={previewMode || (oauthBusy !== null && oauthBusy !== 'test')}
                  >
                    {oauthBusy !== 'test' ? <RefreshCw className="h-3.5 w-3.5" aria-hidden /> : null}
                    Testar consulta
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setDisconnectOpen(true)}
                    disabled={previewMode || oauthBusy !== null}
                    className="text-muted hover:bg-danger/10 hover:text-danger"
                  >
                    Desconectar
                  </Button>
                </div>
              </div>
              {analyticsTest ? <TestResultLine result={analyticsTest} className="mt-3" /> : null}
            </div>
          ) : (
            <div className="rounded-xl border border-line bg-abyss-900/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink-soft">Conexão do canal</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted">
                    O consentimento do Google solicitará acesso offline (refresh token) e será
                    vinculado à sua conta autenticada nesta plataforma.
                  </p>
                </div>
                <Button
                  onClick={() => void handleYouTubeConnect()}
                  loading={oauthBusy === 'start'}
                  disabled={previewMode || (oauthBusy !== null && oauthBusy !== 'start')}
                >
                  {oauthBusy !== 'start' ? <MonitorPlay className="h-4 w-4" aria-hidden /> : null}
                  Conectar meu canal do YouTube
                </Button>
              </div>
              {analyticsTest ? <TestResultLine result={analyticsTest} className="mt-3" /> : null}
            </div>
          )}

          <p className="text-[11px] leading-relaxed text-faint">
            Escopos solicitados: <code>https://www.googleapis.com/auth/yt-analytics.readonly</code>{' '}
            (métricas) e <code>https://www.googleapis.com/auth/youtube.readonly</code>{' '}
            (identificação do canal). Parâmetros: <code>access_type=offline</code> e{' '}
            <code>prompt=consent</code>. O refresh token é salvo exclusivamente no Supabase Vault e
            o access token é renovado automaticamente quando expira.
          </p>

          <div className="border-t border-line/70 pt-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium text-ink-soft">Credenciais OAuth do Google Cloud</p>
              <p className="text-[11px] text-faint">
                O Refresh Token é preenchido automaticamente pelo fluxo OAuth; os campos permitem
                também armazenamento manual.
              </p>
            </div>
            <div className="space-y-3">
              {ANALYTICS_FIELDS.map((meta) => {
                const fieldInfo = analyticsStatus?.fields[meta.statusKey] ?? {
                  configured: false,
                  source: null as KeySource,
                }
                const busy = analyticsBusy[meta.field] ?? null
                return (
                  <div key={meta.field} className="rounded-xl border border-line bg-abyss-900/40 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <KeyRound className="h-4 w-4 text-muted" aria-hidden />
                        <p className="text-sm font-medium text-ink-soft">{meta.label}</p>
                      </div>
                      <KeyStatusBadge
                        configured={fieldInfo.configured}
                        source={fieldInfo.source}
                        unknown={statusUnknown && !checking}
                        pending={checking && statusUnknown}
                      />
                    </div>

                    <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                      <div className="min-w-0 flex-1">
                        <SecretInput
                          id={`youtube-analytics-${meta.field}`}
                          ariaLabel={`${meta.label} da YouTube Analytics API`}
                          value={analyticsInputs[meta.field] ?? ''}
                          onChange={(value) =>
                            setAnalyticsInputs((previous) => ({ ...previous, [meta.field]: value }))
                          }
                          placeholder={
                            fieldInfo.configured
                              ? '•••••••• (credencial já configurada no servidor)'
                              : meta.placeholder
                          }
                          disabled={previewMode || busy !== null}
                        />
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <Button
                          size="sm"
                          onClick={() => void handleAnalyticsSave(meta.field)}
                          loading={busy === 'save'}
                          disabled={previewMode || (busy !== null && busy !== 'save')}
                        >
                          <Save className="h-3.5 w-3.5" aria-hidden />
                          Salvar
                        </Button>
                        {fieldInfo.source === 'vault' ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => void handleAnalyticsDelete(meta.field)}
                            loading={busy === 'delete'}
                            disabled={previewMode || busy !== null}
                            className="text-faint hover:bg-danger/10 hover:text-danger"
                            aria-label={`Remover ${meta.label} salvo no painel`}
                            title="Remover credencial salva no painel"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden />
                          </Button>
                        ) : null}
                      </div>
                    </div>

                    {fieldInfo.source === 'env' ? (
                      <p className="mt-2 text-[11px] leading-relaxed text-faint">
                        Credencial atual definida em {meta.envName} (ambiente do servidor). Ao salvar
                        aqui, ela passa a ter prioridade.
                      </p>
                    ) : null}
                  </div>
                )
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ------------------------------------------------------------------- */}
      {/* Ambiente e segurança                                                */}
      {/* ------------------------------------------------------------------- */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Ambiente e segurança</CardTitle>
            <CardDescription>
              Estados verificados no navegador e no servidor. Nenhuma chave de terceiros é exposta
              ao frontend.
            </CardDescription>
          </div>
          <Lock className="h-4 w-4 text-faint" aria-hidden />
        </CardHeader>
        <CardContent className="space-y-3">
          <EnvRow
            label="Supabase configurado no frontend"
            ok={configured}
            okLabel="Configurado"
            failLabel="Ausente"
          />
          <EnvRow
            label="Sessão autenticada (Supabase Auth)"
            ok={Boolean(user)}
            okLabel="Ativa"
            failLabel="Sem sessão"
          />
          <EnvRow
            label="Supabase Vault (chaves pelo painel)"
            ok={Boolean(status?.vaultAvailable)}
            okLabel="Disponível"
            failLabel={statusUnknown ? 'Não verificado' : 'Indisponível'}
            pending={checking && statusUnknown}
          />
          <details className="group rounded-xl border border-line bg-abyss-900/50">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-medium text-ink-soft">
              Configuração alternativa por secrets do ambiente
              <span className="text-faint transition group-open:rotate-180">▾</span>
            </summary>
            <div className="border-t border-line/70 p-3.5">
              <pre className="overflow-x-auto rounded-lg border border-line bg-abyss-950/70 p-3 font-mono text-[11px] leading-relaxed text-ink-soft">
{`supabase secrets set DEEPSEEK_API_KEY=sua_chave \\
  FIRECRAWL_API_KEY_1=chave_1 \\
  # ... até FIRECRAWL_API_KEY_6 \\
  YOUTUBE_API_KEY=sua_chave

supabase functions deploy \\
  integration-status integration-keys ai-agent \\
  firecrawl-proxy youtube-proxy youtube-oauth
supabase functions deploy youtube-oauth-callback --no-verify-jwt`}
              </pre>
              <p className="mt-2 text-[11px] leading-relaxed text-faint">
                As chaves salvas pelo painel (Vault) têm prioridade sobre as variáveis de ambiente.
                As credenciais OAuth da YouTube Analytics também aceitam fallback por{' '}
                <code className="text-[10px]">YOUTUBE_OAUTH_CLIENT_ID</code>,{' '}
                <code className="text-[10px]">YOUTUBE_OAUTH_CLIENT_SECRET</code> e{' '}
                <code className="text-[10px]">YOUTUBE_OAUTH_REFRESH_TOKEN</code>. O callback público
                do OAuth é a Edge Function <code className="text-[10px]">youtube-oauth-callback</code>{' '}
                (protegida por state assinado, sem JWT de sessão).
              </p>
            </div>
          </details>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={disconnectOpen}
        title="Desconectar canal do YouTube"
        description="Isso revoga a autorização no Google, remove o refresh token do Supabase Vault e limpa os metadados de conexão. Você poderá reconectar quando quiser."
        confirmLabel="Desconectar"
        loading={oauthBusy === 'disconnect'}
        onConfirm={() => void handleYouTubeDisconnect()}
        onClose={() => {
          if (oauthBusy !== 'disconnect') setDisconnectOpen(false)
        }}
      />
    </div>
  )
}

function KeyStatusBadge({
  configured,
  source,
  unknown,
  pending,
}: {
  configured: boolean
  source: KeySource
  unknown?: boolean
  pending?: boolean
}) {
  if (pending) return <Badge tone="neutral">Verificando…</Badge>
  if (unknown) return <Badge tone="neutral">Não verificado</Badge>
  if (configured) {
    return (
      <Badge tone={source === 'vault' ? 'success' : 'brand'}>
        {source === 'vault' ? 'Salva no painel' : 'Via ambiente'}
      </Badge>
    )
  }
  return <Badge tone="neutral">Não configurada</Badge>
}

function SecretInput({
  id,
  value,
  onChange,
  placeholder,
  disabled,
  ariaLabel,
}: {
  id: string
  value: string
  onChange: (value: string) => void
  placeholder: string
  disabled?: boolean
  ariaLabel: string
}) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="relative">
      <Input
        id={id}
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        aria-label={ariaLabel}
        autoComplete="off"
        spellCheck={false}
        className="pr-10 font-mono text-xs"
      />
      <button
        type="button"
        onClick={() => setVisible((current) => !current)}
        disabled={disabled}
        className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded-md p-1.5 text-faint transition hover:text-ink-soft disabled:cursor-not-allowed disabled:opacity-50"
        aria-label={visible ? 'Ocultar valor digitado' : 'Mostrar valor digitado'}
        title={visible ? 'Ocultar' : 'Mostrar'}
      >
        {visible ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
      </button>
    </div>
  )
}

function TestResultLine({ result, className }: { result: KeyTestResult; className?: string }) {
  const tone = testTone[result.status]
  return (
    <div
      className={cn(
        'flex items-start gap-2 rounded-lg border px-3 py-2 text-xs leading-relaxed',
        resultContainer[tone],
        className,
      )}
    >
      {result.status === 'ok' ? (
        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" aria-hidden />
      ) : (
        <XCircle
          className={cn(
            'mt-0.5 h-3.5 w-3.5 shrink-0',
            tone === 'danger' ? 'text-danger' : tone === 'warning' ? 'text-warning' : 'text-faint',
          )}
          aria-hidden
        />
      )}
      <span className="min-w-0 flex-1">
        <span className="font-semibold">
          {testLabel[result.status]} — {quickMessages[result.status]}.
        </span>{' '}
        {result.message}
      </span>
    </div>
  )
}

function EnvRow({
  label,
  ok,
  okLabel,
  failLabel,
  pending,
}: {
  label: string
  ok: boolean
  okLabel: string
  failLabel: string
  pending?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-abyss-900/40 px-3.5 py-2.5">
      <span className="flex items-center gap-2 text-xs text-ink-soft">
        {ok ? (
          <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden />
        ) : (
          <XCircle className="h-4 w-4 shrink-0 text-faint" aria-hidden />
        )}
        {label}
      </span>
      <span
        className={cn(
          'text-[11px] font-medium',
          pending
            ? 'animate-pulse-soft text-muted'
            : ok
              ? 'text-success'
              : 'text-faint',
        )}
      >
        {ok ? okLabel : failLabel}
      </span>
    </div>
  )
}
