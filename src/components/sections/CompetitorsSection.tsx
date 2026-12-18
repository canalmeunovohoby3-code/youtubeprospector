import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowUpRight,
  ExternalLink,
  Eye,
  Flame,
  Pencil,
  Plus,
  RefreshCw,
  ScanSearch,
  TrendingUp,
  Users,
} from 'lucide-react'
import { ChannelFormModal } from '@/components/channels/ChannelFormModal'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { LoadingState } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/useToast'
import { useAuth } from '@/hooks/useAuth'
import { useQuery } from '@/hooks/useQuery'
import { auditStatusMeta } from '@/lib/labels'
import { formatDateTime, getErrorMessage } from '@/lib/utils'
import { syncChannel } from '@/services/integrations/channelSync'
import { listAudits } from '@/services/supabase/audits'
import { listChannels } from '@/services/supabase/channels'
import { listMonitors } from '@/services/supabase/monitors'
import { listChannelSnapshots } from '@/services/supabase/snapshots'
import type { AuditWithChannel, ChannelWithSettings, ChannelSnapshot, MonitorWithChannel } from '@/types/domain'
import { parseSnapshot, type InsightVideo } from '@/types/insights'

type CompetitorsData = {
  competitors: ChannelWithSettings[]
  monitors: MonitorWithChannel[]
  snapshots: ChannelSnapshot[]
  audits: AuditWithChannel[]
}

const numberFormat = new Intl.NumberFormat('pt-BR')

function formatNumber(value: number | null | undefined): string {
  return value === null || value === undefined ? 'Indisponível' : numberFormat.format(value)
}

function VideoLine({ video, showOutlierReason = false }: { video: InsightVideo; showOutlierReason?: boolean }) {
  return (
    <li className="rounded-lg border border-line/70 bg-abyss-900/40 px-3 py-2.5">
      <div className="flex items-start justify-between gap-2">
        <a
          href={video.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-w-0 items-start gap-1 text-[13px] leading-snug font-medium text-ink-soft transition hover:text-brand-200"
        >
          <span className="line-clamp-2">{video.title}</span>
          <ArrowUpRight className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
        </a>
        {video.outlier ? <Badge tone="success">Fora do padrão</Badge> : null}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted">
        <span>Visualizações: <span className="text-ink-soft tabular-nums">{formatNumber(video.view_count)}</span></span>
        {video.published_at ? <span>Publicado: {formatDateTime(video.published_at)}</span> : null}
        {video.views_per_subscriber !== null ? (
          <span>views/inscritos: <span className="text-ink-soft tabular-nums">{video.views_per_subscriber.toLocaleString('pt-BR')}×</span></span>
        ) : null}
        {video.performance_vs_channel_sample !== null ? (
          <span>vs. mediana do canal: <span className="text-ink-soft tabular-nums">{video.performance_vs_channel_sample.toLocaleString('pt-BR')}×</span></span>
        ) : null}
      </div>
      {showOutlierReason && video.outlier_reasons.length > 0 ? (
        <ul className="mt-1.5 space-y-0.5">
          {video.outlier_reasons.map((reason, index) => (
            <li key={`${reason}-${index}`} className="flex items-start gap-1.5 text-[11px] leading-relaxed text-success">
              <TrendingUp className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
              {reason}
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  )
}

export function CompetitorsSection() {
  const { previewMode } = useAuth()
  const toast = useToast()
  const { data, loading, error, reload } = useQuery<CompetitorsData>(
    async () => {
      if (previewMode) return { competitors: [], monitors: [], snapshots: [], audits: [] }
      const [channels, monitors, snapshots, audits] = await Promise.all([
        listChannels(),
        listMonitors(),
        listChannelSnapshots(),
        listAudits(),
      ])
      return {
        competitors: channels.filter((channel) => !channel.is_owned),
        monitors,
        snapshots,
        audits,
      }
    },
    [previewMode],
  )
  const [formState, setFormState] = useState<{ channel: ChannelWithSettings | null } | null>(null)
  const [syncingId, setSyncingId] = useState<string | null>(null)

  const competitors = data?.competitors ?? []
  const monitors = data?.monitors ?? []
  const snapshots = data?.snapshots ?? []
  const audits = data?.audits ?? []

  const monitorByChannel = new Map(monitors.map((monitor) => [monitor.channel_id, monitor]))
  const snapshotsByMonitor = new Map<string, ChannelSnapshot[]>()
  for (const snapshot of snapshots) {
    const list = snapshotsByMonitor.get(snapshot.monitor_id) ?? []
    list.push(snapshot)
    snapshotsByMonitor.set(snapshot.monitor_id, list)
  }

  const handleSync = async (channel: ChannelWithSettings) => {
    setSyncingId(channel.id)
    try {
      await syncChannel(channel.id)
      toast({
        tone: 'success',
        title: 'Dados públicos atualizados',
        description: `${channel.title} — snapshot salvo no histórico.`,
      })
      reload()
    } catch (syncError) {
      toast({
        tone: 'error',
        title: `Falha ao coletar dados de ${channel.title}`,
        description: getErrorMessage(syncError),
      })
    } finally {
      setSyncingId(null)
    }
  }

  return (
    <div className="space-y-6">
      <Alert tone="info" title="Dados públicos de canais concorrentes">
        A coleta de concorrentes usa exclusivamente dados públicos da YouTube Data API v3 (inscritos
        públicos, visualizações, vídeos recentes e populares). Métricas privadas do YouTube
        Analytics nunca são coletadas ou exibidas para concorrentes — elas existem apenas para o
        seu canal próprio conectado.
      </Alert>

      {error ? (
        <Alert tone="danger" title="Erro ao carregar concorrentes">
          {error}
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="font-display text-sm font-semibold tracking-[-0.01em] text-ink">
            Canais concorrentes cadastrados
          </h2>
          <Badge tone="neutral">{competitors.length}</Badge>
          <Link to="/canais" className="ml-1 text-xs font-medium text-brand-300 transition hover:text-brand-200">
            Gerenciar em Meus Canais
          </Link>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="icon"
            onClick={reload}
            loading={loading}
            aria-label="Atualizar concorrentes e auditorias"
            title="Atualizar"
          >
            {!loading ? <RefreshCw className="h-4 w-4" aria-hidden /> : null}
          </Button>
          <Button
            size="sm"
            onClick={() => setFormState({ channel: null })}
            disabled={previewMode}
            title={previewMode ? 'Disponível com sessão autenticada' : 'Cadastro manual de canal concorrente'}
          >
            <Plus className="h-4 w-4" aria-hidden />
            Cadastrar concorrente
          </Button>
        </div>
      </div>

      {loading ? (
        <LoadingState label="Carregando concorrentes…" />
      ) : competitors.length === 0 ? (
        <EmptyState
          icon={ScanSearch}
          title="Nenhum canal concorrente cadastrado"
          description="Cadastre manualmente canais concorrentes (com ID do YouTube ou @handle) para coletar dados públicos, acompanhar vídeos recentes/populares, comparar desempenho e identificar vídeos fora do padrão."
          hint="Cadastro manual · dados públicos da YouTube Data API v3"
          action={
            <Button onClick={() => setFormState({ channel: null })} disabled={previewMode}>
              <Plus className="h-4 w-4" aria-hidden />
              Cadastrar concorrente
            </Button>
          }
        />
      ) : (
        <>
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Comparação de desempenho</CardTitle>
                <CardDescription>
                  Métricas públicas do snapshot mais recente de cada concorrente. Canais sem coleta
                  aparecem como “Sem dados coletados”.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-xs">
                <thead>
                  <tr className="border-b border-line/70 text-[10px] tracking-wide text-faint uppercase">
                    <th className="py-2 pr-3 font-semibold">Canal</th>
                    <th className="py-2 pr-3 font-semibold">Inscritos</th>
                    <th className="py-2 pr-3 font-semibold">Views totais</th>
                    <th className="py-2 pr-3 font-semibold">Vídeos recentes</th>
                    <th className="py-2 pr-3 font-semibold">Fora do padrão</th>
                    <th className="py-2 pr-3 font-semibold">Última coleta</th>
                    <th className="py-2 font-semibold">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/50">
                  {competitors.map((channel) => {
                    const monitor = monitorByChannel.get(channel.id)
                    const channelSnapshots = monitor
                      ? (snapshotsByMonitor.get(monitor.id) ?? [])
                      : []
                    const latest = channelSnapshots[0] ?? null
                    const snapshot = latest ? parseSnapshot(latest) : null
                    const busy = syncingId === channel.id
                    return (
                      <tr key={channel.id}>
                        <td className="py-3 pr-3 font-medium text-ink">{channel.title}</td>
                        <td className="py-3 pr-3 text-ink-soft tabular-nums">
                          {snapshot ? formatNumber(snapshot.metrics.subscriber_count) : 'Sem coleta'}
                        </td>
                        <td className="py-3 pr-3 text-ink-soft tabular-nums">
                          {snapshot ? formatNumber(snapshot.metrics.view_count) : '—'}
                        </td>
                        <td className="py-3 pr-3 text-ink-soft tabular-nums">
                          {snapshot ? snapshot.metrics.recent_videos_collected : '—'}
                        </td>
                        <td className="py-3 pr-3 text-ink-soft tabular-nums">
                          {snapshot ? snapshot.metrics.outliers_count : '—'}
                        </td>
                        <td className="py-3 pr-3 text-faint">
                          {latest ? formatDateTime(latest.captured_at) : 'Sem dados coletados'}
                        </td>
                        <td className="py-3">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => void handleSync(channel)}
                            loading={busy}
                            disabled={previewMode}
                          >
                            {!busy ? <RefreshCw className="h-3.5 w-3.5" aria-hidden /> : null}
                            Atualizar dados
                          </Button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </CardContent>
          </Card>

          <section className="space-y-4">
            {competitors.map((channel) => {
              const monitor = monitorByChannel.get(channel.id)
              const channelSnapshots = monitor ? (snapshotsByMonitor.get(monitor.id) ?? []) : []
              const latest = channelSnapshots[0] ?? null
              const snapshot = latest ? parseSnapshot(latest) : null
              const busy = syncingId === channel.id
              const outliers = snapshot?.videos.filter((video) => video.outlier) ?? []
              return (
                <Card key={channel.id} className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-base font-semibold text-ink">
                          {channel.title}
                        </h3>
                        {(() => {
                          const profileNiche =
                            typeof channel.channel_profile?.main_niche === 'string'
                              ? channel.channel_profile.main_niche
                              : typeof channel.channel_profile?.main_segment === 'string'
                                ? channel.channel_profile.main_segment
                                : null
                          const nicheLabel = profileNiche || channel.niche
                          return nicheLabel ? (
                            <Badge tone="brand" className="max-w-full leading-snug whitespace-normal break-words">
                              {nicheLabel}
                            </Badge>
                          ) : null
                        })()}
                        {channel.channel_profile ? <Badge tone="success">Perfil editorial</Badge> : null}
                        <Badge tone="neutral">Dados públicos</Badge>
                      </div>
                      {typeof channel.channel_profile?.editorial_identity === 'string' ? (
                        <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted">
                          {channel.channel_profile.editorial_identity}
                        </p>
                      ) : null}
                      <p className="mt-1 text-xs text-muted">
                        {channel.handle ?? 'Sem @handle'}
                        {channel.youtube_channel_id ? ` · ${channel.youtube_channel_id}` : ' · sem ID cadastrado'}
                      </p>
                      {channel.description ? (
                        <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-muted">
                          {channel.description}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {channel.url ? (
                        <a
                          href={channel.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line-strong bg-overlay-2 px-3 text-xs font-medium text-ink-soft transition hover:border-brand-400/40 hover:text-ink"
                        >
                          Abrir canal
                          <ExternalLink className="h-3 w-3" aria-hidden />
                        </a>
                      ) : null}
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setFormState({ channel })}
                        disabled={previewMode}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden />
                        Editar
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => void handleSync(channel)}
                        loading={busy}
                        disabled={previewMode || busy}
                      >
                        {!busy ? <RefreshCw className="h-3.5 w-3.5" aria-hidden /> : null}
                        {snapshot ? 'Atualizar dados' : 'Coletar dados'}
                      </Button>
                    </div>
                  </div>

                  {!snapshot || !latest ? (
                    <div className="mt-4 rounded-xl border border-dashed border-line px-4 py-6 text-center text-[13px] text-muted">
                      Nenhum dado público coletado ainda para este canal. Clique em “Coletar dados”
                      para buscar inscritos, visualizações e vídeos recentes na YouTube Data API v3.
                    </div>
                  ) : (
                    <>
                      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <div className="rounded-xl border border-line bg-abyss-900/40 p-3.5">
                          <p className="flex items-center gap-1.5 text-[10px] tracking-wide text-faint uppercase">
                            <Users className="h-3.5 w-3.5" aria-hidden /> Inscritos
                          </p>
                          <p className="mt-1 text-sm font-semibold text-ink tabular-nums">
                            {snapshot.metrics.hidden_subscriber_count
                              ? 'Oculto no YouTube'
                              : formatNumber(snapshot.metrics.subscriber_count)}
                          </p>
                        </div>
                        <div className="rounded-xl border border-line bg-abyss-900/40 p-3.5">
                          <p className="flex items-center gap-1.5 text-[10px] tracking-wide text-faint uppercase">
                            <Eye className="h-3.5 w-3.5" aria-hidden /> Views totais
                          </p>
                          <p className="mt-1 text-sm font-semibold text-ink tabular-nums">
                            {formatNumber(snapshot.metrics.view_count)}
                          </p>
                        </div>
                        <div className="rounded-xl border border-line bg-abyss-900/40 p-3.5">
                          <p className="flex items-center gap-1.5 text-[10px] tracking-wide text-faint uppercase">
                            <Flame className="h-3.5 w-3.5" aria-hidden /> Fora do padrão
                          </p>
                          <p className="mt-1 text-sm font-semibold text-ink tabular-nums">
                            {snapshot.metrics.outliers_count} de {snapshot.metrics.recent_videos_collected}
                          </p>
                        </div>
                        <div className="rounded-xl border border-line bg-abyss-900/40 p-3.5">
                          <p className="text-[10px] tracking-wide text-faint uppercase">Última coleta</p>
                          <p className="mt-1 text-xs text-ink-soft">
                            {formatDateTime(latest.captured_at)}
                          </p>
                        </div>
                      </div>

                      {snapshot.criteria.description ? (
                        <p className="mt-3 text-[11px] leading-relaxed text-faint">
                          <span className="font-medium text-muted">Critério de fora do padrão:</span>{' '}
                          {snapshot.criteria.description}
                        </p>
                      ) : null}

                      <div className="mt-4 grid gap-4 lg:grid-cols-2">
                        <div>
                          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-ink-soft">
                            <TrendingUp className="h-3.5 w-3.5 text-brand-300" aria-hidden />
                            Vídeos fora do padrão ({outliers.length})
                          </p>
                          {outliers.length === 0 ? (
                            <p className="rounded-lg border border-dashed border-line px-3 py-4 text-xs text-muted">
                              Nenhum vídeo atendeu aos critérios transparentes nesta amostra.
                            </p>
                          ) : (
                            <ul className="space-y-2">
                              {outliers.slice(0, 5).map((video) => (
                                <VideoLine key={video.video_id} video={video} showOutlierReason />
                              ))}
                            </ul>
                          )}
                        </div>
                        <div className="space-y-4">
                          <div>
                            <p className="mb-2 text-xs font-semibold text-ink-soft">
                              Vídeos mais populares da amostra
                            </p>
                            <ul className="space-y-2">
                              {snapshot.popular_videos.slice(0, 4).map((video) => (
                                <VideoLine key={video.video_id} video={video} />
                              ))}
                            </ul>
                          </div>
                          <div>
                            <p className="mb-2 text-xs font-semibold text-ink-soft">
                              Vídeos recentes
                            </p>
                            <ul className="space-y-2">
                              {snapshot.recent_videos.slice(0, 4).map((video) => (
                                <VideoLine key={video.video_id} video={video} />
                              ))}
                            </ul>
                          </div>
                        </div>
                      </div>

                      {channelSnapshots.length > 1 ? (
                        <details className="mt-4 rounded-xl border border-line bg-abyss-900/30">
                          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-medium text-ink-soft">
                            Histórico de coletas ({channelSnapshots.length})
                            <span className="text-faint">▾</span>
                          </summary>
                          <ul className="divide-y divide-line/50 border-t border-line/70">
                            {channelSnapshots.slice(0, 10).map((item) => {
                              const parsed = parseSnapshot(item)
                              return (
                                <li
                                  key={item.id}
                                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-[11px] text-muted"
                                >
                                  <span>{formatDateTime(item.captured_at)}</span>
                                  <span>
                                    Inscritos: {formatNumber(parsed.metrics.subscriber_count)} · Views:{' '}
                                    {formatNumber(parsed.metrics.view_count)} · Vídeos:{' '}
                                    {parsed.metrics.recent_videos_collected} · Outliers:{' '}
                                    {parsed.metrics.outliers_count}
                                  </span>
                                </li>
                              )
                            })}
                          </ul>
                        </details>
                      ) : null}
                    </>
                  )}
                </Card>
              )
            })}
          </section>
        </>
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

      {audits.length > 0 ? (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-sm font-semibold tracking-[-0.01em] text-ink">
              Auditorias registradas
            </h2>
            <Badge tone="neutral">{audits.length}</Badge>
          </div>
          <div className="space-y-3">
            {audits.map((audit) => {
              const status = auditStatusMeta[audit.status] ?? {
                label: audit.status,
                tone: 'neutral' as const,
              }
              return (
                <Card key={audit.id} className="p-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={status.tone}>{status.label}</Badge>
                    <span className="text-[13px] font-medium text-ink-soft">
                      {audit.channel?.title ?? 'Canal removido'}
                    </span>
                    <span className="ml-auto text-[11px] text-faint">
                      {formatDateTime(audit.created_at)}
                    </span>
                  </div>
                  {audit.summary ? (
                    <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{audit.summary}</p>
                  ) : null}
                </Card>
              )
            })}
          </div>
        </section>
      ) : null}
    </div>
  )
}
