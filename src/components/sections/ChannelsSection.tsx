import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { MonitorPlay, Pencil, Plus, RefreshCw, Trash2, Tv } from 'lucide-react'
import { ChannelFormModal } from '@/components/channels/ChannelFormModal'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { ConfirmDialog } from '@/components/ui/Modal'
import { LoadingState } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/useToast'
import { useAuth } from '@/hooks/useAuth'
import { useQuery } from '@/hooks/useQuery'
import { cn, formatDate, getErrorMessage, getInitials, isPreviewUrl } from '@/lib/utils'
import { syncChannel } from '@/services/integrations/channelSync'
import { startYouTubeOAuth } from '@/services/integrations/youtubeOAuth'
import { deleteChannel, listChannels } from '@/services/supabase/channels'
import { listMonitors } from '@/services/supabase/monitors'
import { listChannelSnapshots } from '@/services/supabase/snapshots'
import type { ChannelSnapshot, ChannelWithSettings, MonitorWithChannel } from '@/types/domain'
import { parseSnapshot } from '@/types/insights'

type ChannelsData = {
  channels: ChannelWithSettings[]
  monitors: MonitorWithChannel[]
  snapshots: ChannelSnapshot[]
}

type FilterValue = 'all' | 'owned' | 'competitor'

const filters: { value: FilterValue; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'owned', label: 'Meus canais' },
  { value: 'competitor', label: 'Concorrentes' },
]

export function ChannelsSection() {
  const { previewMode } = useAuth()
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const { data, loading, error, reload } = useQuery<ChannelsData>(
    async () => {
      if (previewMode) return { channels: [], monitors: [], snapshots: [] }
      const [channels, monitors, snapshots] = await Promise.all([
        listChannels(),
        listMonitors(),
        listChannelSnapshots(),
      ])
      return { channels, monitors, snapshots }
    },
    [previewMode],
  )
  const [syncingId, setSyncingId] = useState<string | null>(null)
  const [filter, setFilter] = useState<FilterValue>('all')
  const [formState, setFormState] = useState<{ channel: ChannelWithSettings | null } | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ChannelWithSettings | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [oauthBusy, setOauthBusy] = useState(false)
  const [oauthNotice, setOauthNotice] = useState<{
    tone: 'success' | 'warning' | 'danger'
    title: string
    message: string
  } | null>(null)

  useEffect(() => {
    const result = searchParams.get('youtube')
    if (!result) return
    if (result === 'connected') {
      const channelAction = searchParams.get('channel')
      const check = searchParams.get('check')
      const importMessage =
        channelAction === 'updated'
          ? 'Os dados do canal já cadastrado foram atualizados com as informações reais do YouTube (canal próprio).'
          : 'O canal próprio foi cadastrado automaticamente com os dados reais do YouTube.'
      if (check === 'ok') {
        setOauthNotice({
          tone: 'success',
          title: 'Canal do YouTube conectado',
          message: `${importMessage} A consulta de verificação à YouTube Analytics API foi concluída com sucesso.`,
        })
      } else {
        setOauthNotice({
          tone: 'warning',
          title: 'Canal do YouTube importado com alerta',
          message: `${importMessage} A consulta de verificação à YouTube Analytics API falhou; verifique o status em Integrações e use "Testar consulta".`,
        })
      }
    } else {
      const reason = searchParams.get('reason')
      const messages: Record<string, string> = {
        channel_not_found: 'A conta Google autorizada não possui um canal do YouTube vinculado.',
        channel_lookup_failed:
          'Não foi possível consultar os dados do canal na YouTube Data API v3. Verifique se a API está habilitada no Google Cloud.',
        channel_save_failed:
          'O canal foi autorizado, mas não foi possível salvá-lo em Meus Canais. Tente conectar novamente.',
        access_denied: 'A autorização foi cancelada na tela do Google.',
      }
      setOauthNotice({
        tone: 'danger',
        title: 'Não foi possível conectar o canal do YouTube',
        message:
          (reason && messages[reason]) ||
          'Falha ao concluir a conexão do canal. Tente novamente.',
      })
    }
    const next = new URLSearchParams(searchParams)
    next.delete('youtube')
    next.delete('channel')
    next.delete('check')
    next.delete('reason')
    setSearchParams(next, { replace: true })
    reload()
  }, [searchParams, setSearchParams, reload])

  const handleConnectYouTube = async () => {
    setOauthBusy(true)
    setOauthNotice(null)
    try {
      const { authUrl } = await startYouTubeOAuth(window.location.origin)
      window.location.assign(authUrl)
    } catch (connectError) {
      setOauthBusy(false)
      toast({
        tone: 'error',
        title: 'Não foi possível iniciar a conexão com o YouTube',
        description: getErrorMessage(connectError),
      })
    }
  }

  const channels = data?.channels ?? []
  const monitors = data?.monitors ?? []
  const snapshots = data?.snapshots ?? []

  const monitorIdByChannel = new Map(monitors.map((monitor) => [monitor.channel_id, monitor.id]))
  const latestSnapshotByChannel = new Map<string, ChannelSnapshot>()
  for (const snapshot of snapshots) {
    for (const [channelId, monitorId] of monitorIdByChannel.entries()) {
      if (monitorId === snapshot.monitor_id && !latestSnapshotByChannel.has(channelId)) {
        latestSnapshotByChannel.set(channelId, snapshot)
      }
    }
  }

  const handleSyncChannel = async (channel: ChannelWithSettings) => {
    setSyncingId(channel.id)
    try {
      await syncChannel(channel.id)
      toast({ tone: 'success', title: 'Dados do canal atualizados', description: channel.title })
      reload()
    } catch (syncError) {
      toast({
        tone: 'error',
        title: `Falha ao atualizar ${channel.title}`,
        description: getErrorMessage(syncError),
      })
    } finally {
      setSyncingId(null)
    }
  }

  const counts: Record<FilterValue, number> = {
    all: channels.length,
    owned: channels.filter((channel) => channel.is_owned).length,
    competitor: channels.filter((channel) => !channel.is_owned).length,
  }
  const filtered = channels.filter((channel) => {
    if (filter === 'all') return true
    return filter === 'owned' ? channel.is_owned : !channel.is_owned
  })

  const openCreate = () => setFormState({ channel: null })

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deleteChannel(deleteTarget.id)
      toast({ tone: 'success', title: 'Canal removido', description: deleteTarget.title })
      setDeleteTarget(null)
      reload()
    } catch (deleteError) {
      toast({ tone: 'error', title: 'Não foi possível remover', description: getErrorMessage(deleteError) })
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-5">
      {oauthNotice ? (
        <Alert tone={oauthNotice.tone} title={oauthNotice.title}>
          {oauthNotice.message}
        </Alert>
      ) : null}

      {error ? (
        <Alert tone="danger" title="Erro ao carregar canais">
          {error}
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-xl border border-line bg-panel/70 p-1">
          {filters.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setFilter(item.value)}
              className={cn(
                'cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition',
                filter === item.value
                  ? 'bg-brand-500/15 text-brand-100 shadow-[var(--shadow-filter)]'
                  : 'text-muted hover:text-ink-soft',
              )}
            >
              {item.label}
              <span className="ml-1.5 font-mono text-[10px] text-faint tabular-nums">
                {counts[item.value]}
              </span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="icon"
            onClick={reload}
            loading={loading}
            aria-label="Atualizar canais"
            title="Atualizar"
          >
            {!loading ? <RefreshCw className="h-4 w-4" aria-hidden /> : null}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={openCreate}
            disabled={previewMode}
            title={
              previewMode
                ? 'Disponível com sessão autenticada'
                : 'Cadastro manual para canais concorrentes e de referência'
            }
          >
            <Plus className="h-4 w-4" aria-hidden />
            Novo canal
          </Button>
          <Button
            size="sm"
            onClick={() => void handleConnectYouTube()}
            loading={oauthBusy}
            disabled={previewMode || oauthBusy}
            title={
              previewMode
                ? 'Disponível com sessão autenticada'
                : 'Conectar via OAuth e importar automaticamente o canal próprio'
            }
          >
            {!oauthBusy ? <MonitorPlay className="h-4 w-4" aria-hidden /> : null}
            Conectar meu canal do YouTube
          </Button>
        </div>
      </div>

      {loading ? (
        <LoadingState label="Carregando canais…" />
      ) : channels.length === 0 ? (
        <EmptyState
          icon={Tv}
          title="Nenhum canal cadastrado"
          description="Conecte seu canal próprio pelo Google para importar nome, ID, handle, URL, descrição e thumbnail automaticamente — ou cadastre manualmente canais concorrentes e de referência."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button
                onClick={() => void handleConnectYouTube()}
                loading={oauthBusy}
                disabled={previewMode || oauthBusy}
              >
                {!oauthBusy ? <MonitorPlay className="h-4 w-4" aria-hidden /> : null}
                Conectar meu canal do YouTube
              </Button>
              <Button variant="secondary" onClick={openCreate} disabled={previewMode}>
                <Plus className="h-4 w-4" aria-hidden />
                Cadastrar canal concorrente
              </Button>
            </div>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Tv}
          title="Nenhum canal neste filtro"
          description="Altere o filtro acima ou cadastre um novo canal para esta categoria."
          className="py-10"
        />
      ) : (
        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((channel) => (
            <ChannelCard
              key={channel.id}
              channel={channel}
              latestSnapshot={latestSnapshotByChannel.get(channel.id) ?? null}
              syncing={syncingId === channel.id}
              onSync={() => void handleSyncChannel(channel)}
              onEdit={() => setFormState({ channel })}
              onDelete={() => setDeleteTarget(channel)}
              disabled={previewMode}
            />
          ))}
        </section>
      )}

      {formState ? (
        <ChannelFormModal
          channel={formState.channel}
          onClose={() => setFormState(null)}
          onSaved={() => {
            setFormState(null)
            reload()
          }}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remover canal"
        description={
          deleteTarget
            ? `Tem certeza que deseja remover "${deleteTarget.title}"? As configurações do canal e os monitores vinculados também serão removidos.`
            : ''
        }
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onClose={() => {
          if (!deleting) setDeleteTarget(null)
        }}
      />
    </div>
  )
}

function ChannelCard({
  channel,
  latestSnapshot,
  syncing,
  onSync,
  onEdit,
  onDelete,
  disabled,
}: {
  channel: ChannelWithSettings
  latestSnapshot: ChannelSnapshot | null
  syncing: boolean
  onSync: () => void
  onEdit: () => void
  onDelete: () => void
  disabled?: boolean
}) {
  const snapshot = latestSnapshot ? parseSnapshot(latestSnapshot) : null
  const settings = channel.channel_settings
  const pillars = settings?.content_pillars ?? []
  const metaRows: { label: string; value: string | null | undefined }[] = [
    { label: 'Público-alvo', value: settings?.target_audience },
    { label: 'Tom de voz', value: settings?.tone },
    { label: 'Idioma', value: settings?.language },
    {
      label: 'Duração alvo',
      value:
        settings?.target_duration_minutes != null
          ? `${settings.target_duration_minutes} min`
          : null,
    },
    { label: 'Monetização', value: settings?.monetization_goal },
  ]
  const visibleMeta = metaRows.filter((row) => row.value)

  return (
    <Card className="flex flex-col overflow-hidden">
      <div className="p-5">
        <div className="flex items-start gap-3.5">
          {channel.thumbnail_url && isPreviewUrl(channel.thumbnail_url) ? (
            <img
              src={channel.thumbnail_url}
              alt=""
              className="h-12 w-12 shrink-0 rounded-xl border border-line object-cover"
            />
          ) : (
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-brand-400/25 bg-gradient-to-br from-brand-600/30 to-brand-900/40 font-display text-sm font-semibold text-brand-100">
              {getInitials(channel.title)}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h3
              className="font-display text-[15px] leading-snug font-semibold break-words text-ink"
              title={channel.title}
            >
              {channel.title}
            </h3>
            <p className="mt-0.5 text-xs leading-relaxed break-words text-muted">
              {channel.handle ?? channel.youtube_channel_id ?? formatDate(channel.created_at)}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <Badge tone={channel.is_owned ? 'success' : 'neutral'}>
                {channel.is_owned ? 'Meu canal' : 'Concorrente'}
              </Badge>
              {(() => {
                const profileNiche =
                  typeof channel.channel_profile?.main_niche === 'string'
                    ? channel.channel_profile.main_niche
                    : typeof channel.channel_profile?.main_segment === 'string'
                      ? channel.channel_profile.main_segment
                      : null
                const nicheLabel = profileNiche || channel.niche
                return nicheLabel ? (
                  <Badge
                    tone="brand"
                    className="max-w-full leading-snug whitespace-normal break-words"
                  >
                    {nicheLabel}
                  </Badge>
                ) : null
              })()}
              {channel.channel_profile ? (
                <Badge tone="success" className="max-w-full leading-snug whitespace-normal break-words">
                  Perfil editorial ativo
                </Badge>
              ) : null}
            </div>
            {(() => {
              const identity =
                typeof channel.channel_profile?.editorial_identity === 'string'
                  ? channel.channel_profile.editorial_identity
                  : null
              return identity ? (
                <p className="mt-2 text-[11px] leading-relaxed break-words text-faint">{identity}</p>
              ) : null
            })()}
          </div>
        </div>

        {channel.description ? (
          <p className="mt-4 text-[13px] leading-relaxed break-words text-muted">
            {channel.description}
          </p>
        ) : null}

        <div className="mt-4 border-t border-line/70 pt-4">
          {visibleMeta.length === 0 && pillars.length === 0 ? (
            <p className="text-xs leading-relaxed text-faint">
              Sem configurações estratégicas definidas. Edite o canal para orientar os agentes.
            </p>
          ) : (
            <>
              {pillars.length > 0 ? (
                <div className="mb-3.5">
                  <p className="mb-1.5 text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                    Pilares de conteúdo
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {pillars.slice(0, 4).map((pillar) => (
                      <span
                        key={pillar}
                        className="rounded-lg border border-line bg-abyss-900/60 px-2 py-0.5 text-[11px] text-ink-soft"
                      >
                        {pillar}
                      </span>
                    ))}
                    {pillars.length > 4 ? (
                      <span className="px-1 py-0.5 text-[11px] text-faint">+{pillars.length - 4}</span>
                    ) : null}
                  </div>
                </div>
              ) : null}
              <dl className="grid grid-cols-1 gap-x-4 gap-y-2.5 min-[420px]:grid-cols-2">
                {visibleMeta.map((row) => (
                  <div key={row.label} className="min-w-0">
                    <dt className="text-[10px] tracking-wide text-faint uppercase">{row.label}</dt>
                    <dd className="mt-0.5 text-xs leading-relaxed break-words text-ink-soft" title={row.value ?? ''}>
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </div>
      </div>

      <div className="mx-5 mb-4 rounded-xl border border-line/70 bg-abyss-900/40 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
            {channel.is_owned ? 'Dados públicos + privados disponíveis' : 'Dados públicos (YouTube Data API)'}
          </p>
          {snapshot ? (
            <span className="text-[10px] text-faint">
              Coleta: {formatDate(latestSnapshot?.captured_at ?? null)}
            </span>
          ) : null}
        </div>
        {snapshot ? (
          <div className="mt-2 space-y-1.5 text-xs text-muted">
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              <span>
                Inscritos:{' '}
                <span className="text-ink-soft tabular-nums">
                  {snapshot.metrics.hidden_subscriber_count
                    ? 'oculto'
                    : (snapshot.metrics.subscriber_count?.toLocaleString('pt-BR') ?? 'indisponível')}
                </span>
              </span>
              <span>
                Views totais:{' '}
                <span className="text-ink-soft tabular-nums">
                  {snapshot.metrics.view_count?.toLocaleString('pt-BR') ?? 'indisponível'}
                </span>
              </span>
              <span>
                Vídeos recentes: <span className="text-ink-soft tabular-nums">{snapshot.metrics.recent_videos_collected}</span>
              </span>
            </div>
            {channel.is_owned ? (
              snapshot.metrics.private_analytics?.available ? (
                <p className="text-[11px] leading-relaxed text-success">
                  YouTube Analytics (últimos 28 dias):{' '}
                  {(snapshot.metrics.private_analytics.views ?? 0).toLocaleString('pt-BR')} visualizações ·{' '}
                  {(snapshot.metrics.private_analytics.estimated_minutes_watched ?? 0).toLocaleString('pt-BR')} min assistidos
                </p>
              ) : (
                <p className="text-[11px] leading-relaxed text-faint">
                  Analytics privado indisponível: {snapshot.metrics.private_analytics?.reason ?? 'conecte o canal em Integrações.'}
                </p>
              )
            ) : (
              <p className="text-[11px] leading-relaxed text-faint">
                Métricas privadas do YouTube Analytics não são coletadas para concorrentes.
              </p>
            )}
          </div>
        ) : (
          <p className="mt-1.5 text-xs text-muted">
            Nenhuma coleta ainda. Use “Atualizar dados” para buscar métricas públicas reais.
          </p>
        )}
      </div>

      <div className="mt-auto flex flex-col gap-2 border-t border-line/70 bg-abyss-900/40 px-5 py-3">
        <span className="text-[11px] leading-relaxed break-words text-faint">
          Atualizado em {formatDate(channel.updated_at)}
        </span>
        <div className="flex flex-wrap items-center gap-1">
          <Button variant="ghost" size="sm" onClick={onSync} loading={syncing} disabled={disabled || syncing}>
            {!syncing ? <RefreshCw className="h-3.5 w-3.5" aria-hidden /> : null}
            Atualizar dados
          </Button>
          <Button variant="ghost" size="sm" onClick={onEdit} disabled={disabled}>
            <Pencil className="h-3.5 w-3.5" aria-hidden />
            Editar
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={onDelete}
            disabled={disabled}
            className="text-faint hover:bg-danger/10 hover:text-danger"
            aria-label={`Remover canal ${channel.title}`}
          >
            <Trash2 className="h-4 w-4" aria-hidden />
          </Button>
        </div>
      </div>
    </Card>
  )
}
