import { useState } from 'react'
import {
  ArrowUpRight,
  BarChart3,
  Eye,
  ExternalLink,
  Flame,
  Lightbulb,
  Radar,
  Tags,
  TrendingUp,
  Users,
} from 'lucide-react'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { cn, formatDate, formatDateTime } from '@/lib/utils'
import type { ResearchRun } from '@/types/domain'
import {
  parseMarketMapResult,
  type MarketMapChannel,
  type MarketMapVideo,
} from '@/types/marketMap'

const numberFormat = new Intl.NumberFormat('pt-BR')

function formatNumber(value: number | null): string {
  return value === null ? 'Indisponível' : numberFormat.format(value)
}

function formatRatio(value: number | null): string {
  return value === null
    ? 'indisponível'
    : `${value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}×`
}

function formatDuration(seconds: number | null): string | null {
  if (seconds === null) return null
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const secs = Math.floor(seconds % 60)
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
    : `${minutes}:${String(secs).padStart(2, '0')}`
}

function BasisBadge({ value }: { value: 'dados_comprovados' | 'hipotese' }) {
  return value === 'dados_comprovados' ? (
    <Badge tone="success">Comprovado por dados</Badge>
  ) : (
    <Badge tone="warning">Hipótese</Badge>
  )
}

function EvidenceLinks({
  videoIds,
  channelIds,
  videoById,
  channelById,
}: {
  videoIds: string[]
  channelIds: string[]
  videoById: Map<string, { title: string; url: string }>
  channelById: Map<string, { title: string; url: string }>
}) {
  const links: Array<{ label: string; url: string; kind: 'video' | 'canal' }> = []
  const seen = new Set<string>()
  for (const id of videoIds) {
    const video = videoById.get(id)
    if (video && !seen.has(video.url)) {
      seen.add(video.url)
      links.push({ label: video.title, url: video.url, kind: 'video' })
    }
  }
  for (const id of channelIds) {
    const channel = channelById.get(id)
    if (channel && !seen.has(channel.url)) {
      seen.add(channel.url)
      links.push({ label: channel.title, url: channel.url, kind: 'canal' })
    }
  }
  if (links.length === 0) return null
  return (
    <div className="mt-3 border-t border-line/70 pt-2.5">
      <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
        Evidências reais
      </p>
      <ul className="mt-1.5 space-y-1">
        {links.slice(0, 8).map((link) => (
          <li key={link.url}>
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex max-w-full items-start gap-1 text-xs leading-relaxed text-brand-300 transition hover:text-brand-200"
            >
              <span className="truncate">
                {link.kind === 'canal' ? 'Canal: ' : 'Vídeo: '}
                {link.label}
              </span>
              <ArrowUpRight className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}

function VideoCard({ video }: { video: MarketMapVideo | (MarketMapVideo & { channel_title?: string }) }) {
  const duration = formatDuration(video.duration_seconds)
  const channelTitle = video.channel_title
  const channelUrl = video.channel_url ?? `https://www.youtube.com/channel/${video.channel_id}`
  return (
    <article
      className={cn(
        'rounded-xl border p-4 transition-colors',
        video.outlier ? 'border-success/25 bg-success/[0.04]' : 'border-line bg-abyss-900/30',
      )}
    >
      <div className="flex flex-col gap-4 sm:flex-row">
        {video.thumbnail_url ? (
          <a
            href={video.url}
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0"
            aria-label={`Abrir vídeo ${video.title} no YouTube`}
          >
            <img
              src={video.thumbnail_url}
              alt=""
              loading="lazy"
              className="h-24 w-full rounded-lg border border-line object-cover sm:w-40"
            />
          </a>
        ) : null}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {video.outlier ? <Badge tone="success">Fora do padrão</Badge> : null}
            {video.is_small_or_medium ? <Badge tone="brand">Canal pequeno/médio</Badge> : null}
            {video.hidden_subscriber_count ? (
              <Badge tone="neutral">Inscritos ocultos</Badge>
            ) : null}
          </div>
          <a
            href={video.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-flex items-start gap-1 font-display text-[15px] leading-snug font-semibold text-ink transition hover:text-brand-200"
          >
            <span>{video.title}</span>
            <ArrowUpRight className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          </a>
          <p className="mt-1 text-xs text-muted">
            {channelUrl ? (
              <a
                href={channelUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-ink-soft transition hover:text-brand-200"
              >
                {channelTitle || 'Canal'}
              </a>
            ) : (
              channelTitle || 'Canal'
            )}
            {video.published_at ? ` · publicado em ${formatDate(video.published_at)}` : ''}
            {duration ? ` · ${duration}` : ''}
          </p>
          <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5">
              <Eye className="h-3.5 w-3.5 text-faint" aria-hidden />
              Visualizações:{' '}
              <span className="text-ink-soft tabular-nums">{formatNumber(video.view_count)}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5 text-faint" aria-hidden />
              Inscritos do canal:{' '}
              <span className="text-ink-soft tabular-nums">
                {formatNumber(video.subscriber_count)}
              </span>
            </span>
            <span>
              Views/inscritos:{' '}
              <span className="text-ink-soft tabular-nums">
                {formatRatio(video.views_per_subscriber)}
              </span>
            </span>
            {video.performance_vs_channel_sample !== null ? (
              <span>
                vs. mediana do próprio canal:{' '}
                <span className="text-ink-soft tabular-nums">
                  {formatRatio(video.performance_vs_channel_sample)}
                </span>
              </span>
            ) : null}
          </div>
          {video.relevance_reason ? (
            <p className="mt-2 text-xs leading-relaxed text-ink-soft">
              <span className="font-medium text-brand-300">Por que é interessante:</span>{' '}
              {video.relevance_reason}
            </p>
          ) : null}
          {video.outlier_reasons.length > 0 ? (
            <ul className="mt-1.5 space-y-0.5">
              {video.outlier_reasons.map((reason, index) => (
                <li
                  key={`${reason}-${index}`}
                  className="flex items-start gap-1.5 text-[11px] leading-relaxed text-success"
                >
                  <TrendingUp className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
                  {reason}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </article>
  )
}

function ChannelRow({
  channel,
  expanded,
  onToggle,
  videoById,
  channelById,
}: {
  channel: MarketMapChannel
  expanded: boolean
  onToggle: () => void
  videoById: Map<string, { title: string; url: string }>
  channelById: Map<string, { title: string; url: string }>
}) {
  return (
    <div
      className={cn(
        'rounded-2xl border transition-colors',
        expanded ? 'border-brand-400/40 bg-brand-500/[0.05]' : 'border-line bg-abyss-900/30',
      )}
    >
      <div className="flex items-start gap-3 p-4">
        <button
          type="button"
          onClick={onToggle}
          className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 text-left"
          aria-expanded={expanded}
        >
          {channel.thumbnail_url ? (
            <img
              src={channel.thumbnail_url}
              alt=""
              loading="lazy"
              className="h-12 w-12 shrink-0 rounded-xl border border-line object-cover"
            />
          ) : (
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-line-strong bg-abyss-850 text-brand-300">
              <Radar className="h-5 w-5" aria-hidden />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-display text-sm font-semibold text-ink">{channel.title}</span>
              <Badge tone={channel.channel_category === 'format_reference' ? 'neutral' : 'brand'}>
                {channel.channel_category === 'format_reference'
                  ? 'Referência de formato'
                  : 'Concorrente direto'}
              </Badge>
              {channel.is_small_or_medium ? <Badge tone="brand">Canal pequeno/médio</Badge> : null}
              {channel.is_known_competitor ? <Badge tone="neutral">Concorrente cadastrado</Badge> : null}
              {channel.outlier_count > 0 ? (
                <Badge tone="success">{channel.outlier_count} vídeo(s) fora do padrão</Badge>
              ) : null}
            </div>
            <p className="mt-0.5 text-xs text-muted">
              {channel.handle ?? 'Sem handle público'}
              {channel.country ? ` · ${channel.country}` : ''}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
              <span>
                Inscritos:{' '}
                <span className="text-ink-soft tabular-nums">
                  {channel.hidden_subscriber_count
                    ? 'oculto'
                    : formatNumber(channel.subscriber_count)}
                </span>
              </span>
              <span>
                Vídeos analisados:{' '}
                <span className="text-ink-soft tabular-nums">{channel.videos_analyzed}</span>
              </span>
              {channel.average_views !== null ? (
                <span>
                  Média de views na amostra:{' '}
                  <span className="text-ink-soft tabular-nums">
                    {channel.average_views.toLocaleString('pt-BR')}
                  </span>
                </span>
              ) : null}
            </div>
            <p className="mt-2 text-xs leading-relaxed text-ink-soft">
              <span className="font-medium text-brand-300">
                {channel.channel_category === 'format_reference'
                  ? 'Por que inspira formato:'
                  : 'Por que é concorrente direto:'}
              </span>{' '}
              {channel.similarity_reason}
            </p>
            <p className="mt-1.5 text-[11px] font-medium text-brand-300">
              {expanded ? 'Ocultar vídeos do canal' : 'Clique para ver os vídeos mais relevantes'}
            </p>
          </div>
        </button>
        <a
          href={channel.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-line-strong bg-overlay-2 px-2.5 py-1.5 text-[11px] font-medium text-ink-soft transition hover:border-brand-400/40 hover:text-ink"
          title="Abrir canal no YouTube"
        >
          Abrir
          <ExternalLink className="h-3 w-3" aria-hidden />
        </a>
      </div>
      {expanded ? (
        <div className="space-y-2 border-t border-line/70 p-4">
          <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
            Vídeos relevantes deste canal ({channel.videos.length})
          </p>
          {channel.videos.length === 0 ? (
            <p className="text-xs text-muted">
              Nenhum vídeo público pôde ser analisado para este canal.
            </p>
          ) : (
            channel.videos.map((video) => (
              <VideoCard
                key={video.video_id}
                video={{
                  ...video,
                  channel_title: channel.title,
                  channel_url: channel.url,
                  subscriber_count: channel.subscriber_count,
                }}
              />
            ))
          )}
          <EvidenceLinks
            videoIds={channel.videos.map((video) => video.video_id)}
            channelIds={[]}
            videoById={videoById}
            channelById={channelById}
          />
        </div>
      ) : null}
    </div>
  )
}

export function MarketMapView({ run }: { run: ResearchRun }) {
  const result = parseMarketMapResult(run.result)
  const [showAllChannels, setShowAllChannels] = useState(false)
  const [showAllVideos, setShowAllVideos] = useState(false)
  const [expandedChannelId, setExpandedChannelId] = useState<string | null>(null)

  if (!result) {
    return (
      <Card className="p-5">
        <p className="text-sm text-muted">
          {run.summary || 'Resultado do mapa de mercado indisponível.'}
        </p>
        {run.error_message ? (
          <Alert tone="danger" title="A pesquisa falhou" className="mt-4">
            {run.error_message}
          </Alert>
        ) : null}
      </Card>
    )
  }

  const videoById = new Map<string, { title: string; url: string }>()
  for (const video of result.videos) videoById.set(video.video_id, { title: video.title, url: video.url })
  for (const channel of result.channels) {
    for (const video of channel.videos) {
      if (!videoById.has(video.video_id)) {
        videoById.set(video.video_id, { title: video.title, url: video.url })
      }
    }
  }
  const channelById = new Map<string, { title: string; url: string }>()
  for (const channel of result.channels) {
    channelById.set(channel.channel_id, { title: channel.title, url: channel.url })
  }

  const visibleChannels = showAllChannels ? result.channels : result.channels.slice(0, 10)
  const visibleVideos = showAllVideos ? result.videos : result.videos.slice(0, 15)
  const directCompetitorCount = result.channels.filter(
    (item) => item.channel_category === 'direct_competitor',
  ).length
  const formatReferenceCount = result.channels.filter(
    (item) => item.channel_category === 'format_reference',
  ).length
  const visibleDirectChannels = visibleChannels.filter(
    (item) => item.channel_category !== 'format_reference',
  )
  const visibleFormatChannels = visibleChannels.filter(
    (item) => item.channel_category === 'format_reference',
  )
  const segment = result.segment
  const channel = result.channel
  const topCompetitors = [
    ...result.channels.filter((item) => item.channel_category === 'direct_competitor'),
    ...result.channels.filter((item) => item.channel_category === 'format_reference'),
  ].slice(0, 5)
  const topOpportunities = result.opportunities.slice(0, 3)
  const topTopics = result.underexplored_topics.slice(0, 3)

  return (
    <div className="animate-fade-up space-y-5">
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-4">
            {channel.thumbnail_url ? (
              <img
                src={channel.thumbnail_url}
                alt=""
                className="h-16 w-16 shrink-0 rounded-2xl border border-line object-cover"
              />
            ) : (
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-line-strong bg-abyss-850 text-brand-300">
                <Radar className="h-7 w-7" aria-hidden />
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[10px] font-semibold tracking-[0.14em] text-brand-400 uppercase">
                  Mapa de mercado do canal
                </p>
                <Badge
                  tone={
                    segment.confidence === 'baixa'
                      ? 'warning'
                      : segment.confidence === 'alta'
                        ? 'success'
                        : 'brand'
                  }
                >
                  {segment.confidence === 'alta'
                    ? 'Confiança alta'
                    : segment.confidence === 'baixa'
                      ? 'Confiança baixa'
                      : 'Confiança média'}
                </Badge>
                <Badge tone="neutral">Dados públicos reais</Badge>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <h2 className="font-display text-xl font-semibold tracking-[-0.02em] text-ink">
                  {channel.title}
                </h2>
                <a
                  href={channel.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-brand-300 transition hover:text-brand-200"
                >
                  Abrir canal <ExternalLink className="h-3 w-3" aria-hidden />
                </a>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                <span>
                  Inscritos:{' '}
                  <span className="text-ink-soft tabular-nums">
                    {channel.hidden_subscriber_count ? 'oculto' : formatNumber(channel.subscriber_count)}
                  </span>
                </span>
                <span>
                  Views totais: <span className="text-ink-soft tabular-nums">{formatNumber(channel.view_count)}</span>
                </span>
                <span>
                  Vídeos: <span className="text-ink-soft tabular-nums">{formatNumber(channel.video_count)}</span>
                </span>
                <span>
                  Registrado em: <span className="text-ink-soft">{formatDateTime(run.created_at)}</span>
                </span>
                {result.sources_summary.deepseek_model ? (
                  <span className="font-mono text-[10px] text-faint">
                    {result.sources_summary.deepseek_model}
                  </span>
                ) : null}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge tone="neutral">{result.channels.length} canal(is)</Badge>
            <Badge tone="brand">{directCompetitorCount} concorrente(s) direto(s)</Badge>
            <Badge tone="neutral">{formatReferenceCount} referência(s) de formato</Badge>
            <Badge tone="neutral">{result.videos.length} vídeo(s)</Badge>
            <Badge tone="brand">{result.opportunities.length} oportunidade(s)</Badge>
          </div>
        </div>

        {run.summary || result.warnings.length > 0 ? (
          <details className="mt-3 rounded-xl border border-line bg-abyss-900/40">
            <summary className="cursor-pointer list-none px-3.5 py-2.5 text-xs font-medium text-ink-soft">
              Ver resumo editorial completo e avisos{result.warnings.length > 0 ? ` (${result.warnings.length})` : ''}
            </summary>
            <div className="space-y-2 border-t border-line/70 px-3.5 py-3">
              {run.summary ? (
                <p className="text-[13px] leading-relaxed whitespace-pre-wrap text-ink-soft">{run.summary}</p>
              ) : null}
              {result.warnings.map((warning, index) => (
                <Alert key={`${warning}-${index}`} tone="warning">
                  {warning}
                </Alert>
              ))}
            </div>
          </details>
        ) : null}
      </Card>

      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[10px] font-semibold tracking-[0.14em] text-brand-400 uppercase">Resumo executivo</p>
            <h2 className="mt-1 font-display text-lg font-semibold tracking-[-0.01em] text-ink">
              {segment.main_segment}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={segment.confidence === 'baixa' ? 'warning' : segment.confidence === 'alta' ? 'success' : 'brand'}>
              Confiança {segment.confidence}
            </Badge>
            <Badge tone="neutral">{result.channels.length} canal(is)</Badge>
            <Badge tone="brand">{result.opportunities.length} oportunidade(s)</Badge>
          </div>
        </div>
        {segment.editorial_identity ? (
          <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{segment.editorial_identity}</p>
        ) : null}
        {segment.confidence === 'baixa' || segment.confidence_reason ? (
          <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-faint">
            {segment.confidence === 'baixa' ? 'Classificação com baixa confiança (dados insuficientes). ' : ''}
            {segment.confidence_reason}
          </p>
        ) : null}

        <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <div>
            <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">Principais pilares</p>
            {segment.editorial_pillars.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {segment.editorial_pillars.slice(0, 6).map((item, index) => (
                  <span key={`${item}-${index}`} className="max-w-full rounded-lg border border-brand-400/20 bg-brand-500/[0.06] px-2 py-1 text-[11px] leading-snug break-words text-ink-soft">
                    {item}
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-xs text-muted">Não identificados nos dados.</p>
            )}
          </div>
          <div>
            <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">Formatos identificados</p>
            {segment.content_formats.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {segment.content_formats.slice(0, 6).map((item, index) => (
                  <span key={`${item}-${index}`} className="max-w-full rounded-lg border border-line bg-abyss-900/50 px-2 py-1 text-[11px] leading-snug break-words text-ink-soft">
                    {item}
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-xs text-muted">Não identificados nos dados.</p>
            )}
          </div>
          <div>
            <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">Público provável</p>
            {segment.audience_characteristics.length > 0 ? (
              <ul className="mt-2 space-y-1 text-xs leading-relaxed text-muted">
                {segment.audience_characteristics.slice(0, 4).map((item, index) => (
                  <li key={`${item}-${index}`}>• {item}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-xs text-muted">Não identificado nos dados.</p>
            )}
          </div>
          <div>
            <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">Concorrentes mais relevantes</p>
            {topCompetitors.length > 0 ? (
              <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-muted">
                {topCompetitors.map((item) => (
                  <li key={item.channel_id} className="break-words">
                    <span className="font-medium text-ink-soft">{item.title}</span>{' '}
                    <span className="text-faint">
                      · {item.channel_category === 'format_reference' ? 'referência de formato' : 'concorrente direto'}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-xs text-muted">Nenhum canal relevante encontrado.</p>
            )}
          </div>
          <div className="md:col-span-2">
            <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">Oportunidades identificadas</p>
            {topOpportunities.length > 0 || topTopics.length > 0 ? (
              <ul className="mt-2 space-y-1 text-xs leading-relaxed text-muted">
                {topOpportunities.map((item, index) => (
                  <li key={`${item.title}-${index}`} className="break-words">
                    • <span className="font-medium text-ink-soft">{item.title}</span>
                    {item.basis === 'dados_comprovados' ? <span className="text-success"> · comprovado</span> : <span className="text-faint"> · hipótese</span>}
                  </li>
                ))}
                {topOpportunities.length === 0
                  ? topTopics.map((item, index) => (
                      <li key={`${item.topic}-${index}`} className="break-words">• {item.topic}</li>
                    ))
                  : null}
              </ul>
            ) : (
              <p className="mt-2 text-xs text-muted">Nenhuma oportunidade identificada nesta análise.</p>
            )}
          </div>
        </div>
      </Card>

      <details className="rounded-2xl border border-line bg-panel/70">
        <summary className="cursor-pointer list-none px-5 py-4 text-sm font-semibold text-ink-soft">
          Ver análise completa do segmento, pilares, público e evidências
        </summary>
        <Card className="rounded-none border-0 bg-transparent shadow-none">
        <CardHeader>
          <div>
            <div className="flex items-center gap-2">
              <Radar className="h-4 w-4 text-brand-300" aria-hidden />
              <CardTitle>Segmento identificado automaticamente</CardTitle>
            </div>
            <CardDescription>
              Classificação baseada em descrição, nicho cadastrado e títulos/descrições/métricas
              reais dos vídeos publicados.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-xl border border-brand-400/20 bg-brand-500/[0.06] p-4">
            <p className="text-[10px] font-semibold tracking-[0.14em] text-brand-400 uppercase">
              Segmento principal
            </p>
            <p className="mt-1 font-display text-lg font-semibold text-ink">{segment.main_segment}</p>
            {segment.editorial_identity ? (
              <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft">
                <span className="font-medium text-brand-300">Identidade editorial:</span>{' '}
                {segment.editorial_identity}
              </p>
            ) : null}
            {(segment.confidence === 'baixa' || segment.confidence === 'media' || segment.limitations.length > 0) ? (
              <div className="mt-3 space-y-1.5">
                {segment.confidence_reason ? (
                  <p className="text-xs leading-relaxed text-muted">
                    <span className="font-medium text-ink-soft">Confiança {segment.confidence}:</span>{' '}
                    {segment.confidence_reason}
                  </p>
                ) : null}
                {segment.confidence === 'baixa' ? (
                  <Alert tone="warning">
                    Classificação com baixa confiança: os dados públicos analisados são insuficientes
                    para afirmar o segmento com certeza. {segment.limitations.join(' ')}
                  </Alert>
                ) : null}
              </div>
            ) : null}
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <div>
              <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                Subsegmentos
              </p>
              <ul className="mt-2 space-y-1 text-[13px] leading-relaxed text-muted">
                {segment.subsegments.length > 0
                  ? segment.subsegments.map((item, index) => <li key={`${item}-${index}`}>• {item}</li>)
                  : <li>Não identificados nos dados.</li>}
              </ul>
            </div>
            <div>
              <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                Formatos de conteúdo
              </p>
              <ul className="mt-2 space-y-1 text-[13px] leading-relaxed text-muted">
                {segment.content_formats.length > 0
                  ? segment.content_formats.map((item, index) => <li key={`${item}-${index}`}>• {item}</li>)
                  : <li>Não identificados nos dados.</li>}
              </ul>
            </div>
            <div>
              <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                Características do público
              </p>
              <ul className="mt-2 space-y-1 text-[13px] leading-relaxed text-muted">
                {segment.audience_characteristics.length > 0
                  ? segment.audience_characteristics.map((item, index) => <li key={`${item}-${index}`}>• {item}</li>)
                  : <li>Não identificadas nos dados.</li>}
              </ul>
            </div>
            <div>
              <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                Quem disputa a mesma audiência
              </p>
              <ul className="mt-2 space-y-1 text-[13px] leading-relaxed text-muted">
                {segment.competing_channels_and_formats.length > 0
                  ? segment.competing_channels_and_formats.map((item, index) => <li key={`${item}-${index}`}>• {item}</li>)
                  : <li>Não identificado nos dados.</li>}
              </ul>
            </div>
          </div>
          {segment.narrative_visual_characteristics.length > 0 ||
          segment.recurring_themes.length > 0 ||
          segment.potential_topics.length > 0 ? (
            <div className="grid gap-4 border-t border-line/70 pt-4 md:grid-cols-3">
              {segment.narrative_visual_characteristics.length > 0 ? (
                <div>
                  <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                    Características narrativas e visuais
                  </p>
                  <ul className="mt-2 space-y-1 text-[13px] leading-relaxed text-muted">
                    {segment.narrative_visual_characteristics.map((item, index) => (
                      <li key={`${item}-${index}`}>• {item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {segment.recurring_themes.length > 0 ? (
                <div>
                  <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                    Temas recorrentes
                  </p>
                  <ul className="mt-2 space-y-1 text-[13px] leading-relaxed text-muted">
                    {segment.recurring_themes.map((item, index) => (
                      <li key={`${item}-${index}`}>• {item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {segment.potential_topics.length > 0 ? (
                <div>
                  <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                    Assuntos com maior potencial
                  </p>
                  <ul className="mt-2 space-y-1 text-[13px] leading-relaxed text-muted">
                    {segment.potential_topics.map((item, index) => (
                      <li key={`${item}-${index}`}>• {item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}
          {segment.editorial_pillars.length > 0 ||
          segment.narrative_types.length > 0 ||
          segment.title_characteristics.length > 0 ||
          segment.visual_style.length > 0 ||
          segment.language_style ? (
            <div className="grid gap-4 border-t border-line/70 pt-4 md:grid-cols-2 xl:grid-cols-4">
              {segment.editorial_pillars.length > 0 ? (
                <div>
                  <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                    Pilares editoriais
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {segment.editorial_pillars.map((item, index) => (
                      <span
                        key={`${item}-${index}`}
                        className="max-w-full rounded-lg border border-brand-400/20 bg-brand-500/[0.06] px-2 py-1 text-[11px] leading-snug break-words text-ink-soft"
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}
              {segment.narrative_types.length > 0 ? (
                <div>
                  <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                    Tipos de narrativa
                  </p>
                  <ul className="mt-2 space-y-1 text-[13px] leading-relaxed text-muted">
                    {segment.narrative_types.map((item, index) => (
                      <li key={`${item}-${index}`}>• {item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {segment.title_characteristics.length > 0 ? (
                <div>
                  <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                    Características dos títulos
                  </p>
                  <ul className="mt-2 space-y-1 text-[13px] leading-relaxed text-muted">
                    {segment.title_characteristics.map((item, index) => (
                      <li key={`${item}-${index}`}>• {item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {segment.visual_style.length > 0 || segment.language_style ? (
                <div>
                  <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                    Estilo visual e linguagem
                  </p>
                  <ul className="mt-2 space-y-1 text-[13px] leading-relaxed text-muted">
                    {segment.visual_style.map((item, index) => (
                      <li key={`${item}-${index}`}>• {item}</li>
                    ))}
                    {segment.language_style ? <li>• {segment.language_style}</li> : null}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}
          {segment.cadence.videos_analyzed > 0 ? (
            <div className="border-t border-line/70 pt-3">
              <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                Frequência e formato das publicações analisadas
              </p>
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted">
                <span>
                  Vídeos analisados: <span className="text-ink-soft tabular-nums">{segment.cadence.videos_analyzed}</span>
                </span>
                {segment.cadence.channel_age_days !== null ? (
                  <span>
                    Idade do canal: <span className="text-ink-soft tabular-nums">{segment.cadence.channel_age_days} dia(s)</span>
                  </span>
                ) : null}
                {segment.cadence.uploads_per_month !== null ? (
                  <span>
                    Cadência estimada: <span className="text-ink-soft tabular-nums">{segment.cadence.uploads_per_month.toLocaleString('pt-BR')} uploads/mês</span>
                  </span>
                ) : null}
                {segment.cadence.median_days_between_uploads !== null ? (
                  <span>
                    Intervalo mediano: <span className="text-ink-soft tabular-nums">{segment.cadence.median_days_between_uploads.toLocaleString('pt-BR')} dia(s)</span>
                  </span>
                ) : null}
                {segment.cadence.most_common_format ? (
                  <span>
                    Formato predominante: <span className="text-ink-soft">{segment.cadence.most_common_format === 'short' ? 'Shorts' : segment.cadence.most_common_format === 'long_form' ? 'vídeos longos' : 'misto'}</span>
                  </span>
                ) : null}
                {segment.cadence.long_form_count + segment.cadence.short_count > 0 ? (
                  <span>
                    Amostra: <span className="text-ink-soft tabular-nums">{segment.cadence.long_form_count} longo(s), {segment.cadence.short_count} curto(s)</span>
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}
          {segment.evidence_items.length > 0 ? (
            <div className="border-t border-line/70 pt-3">
              <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                Evidências nos vídeos analisados
              </p>
              <ul className="mt-2 space-y-2 text-[13px] leading-relaxed text-ink-soft">
                {segment.evidence_items.map((item, index) => (
                  <li key={`${item.statement}-${index}`} className="rounded-xl border border-line bg-abyss-900/40 p-3">
                    <p>{item.statement}</p>
                    {item.video_ids.length > 0 ? (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {item.video_ids.map((videoId, videoIndex) => (
                          <a
                            key={`${videoId}-${videoIndex}`}
                            href={`https://www.youtube.com/watch?v=${videoId}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex max-w-full items-center gap-1 rounded-full border border-line-strong bg-overlay-2 px-2.5 py-1 text-[11px] text-brand-300 transition hover:border-brand-400/40 hover:text-brand-200"
                          >
                            <span className="truncate">
                              {item.video_titles[videoIndex] ?? `Vídeo ${videoId}`}
                            </span>
                            <ArrowUpRight className="h-3 w-3 shrink-0" aria-hidden />
                          </a>
                        ))}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="border-t border-line/70 pt-3">
              <Alert tone="warning">
                Não há evidências suficientes nos vídeos analisados para sustentar a classificação
                com confiança.
              </Alert>
            </div>
          )}
          {segment.search_queries.length > 0 || segment.format_reference_queries.length > 0 ? (
            <div className="space-y-1 text-[11px] leading-relaxed text-faint">
              {segment.search_queries.length > 0 ? (
                <p>
                  Consultas de concorrentes diretos: {segment.search_queries.map((query) => `"${query}"`).join(' · ')}
                </p>
              ) : null}
              {segment.format_reference_queries.length > 0 ? (
                <p>
                  Consultas de referências de formato: {segment.format_reference_queries.map((query) => `"${query}"`).join(' · ')}
                </p>
              ) : null}
            </div>
          ) : null}
        </CardContent>
        </Card>
      </details>

      <Card>
        <CardHeader>
          <div>
            <div className="flex items-center gap-2">
              <Radar className="h-4 w-4 text-brand-300" aria-hidden />
              <CardTitle>Canais encontrados</CardTitle>
              <Badge tone="neutral">{result.channels.length}</Badge>
              <Badge tone="brand">{directCompetitorCount} concorrente(s) direto(s)</Badge>
              <Badge tone="neutral">{formatReferenceCount} referência(s) de formato</Badge>
            </div>
            <CardDescription>
              Separados em concorrentes diretos (mesma proposta editorial e público) e referências de
              formato (outros segmentos com narrativas, experiências, desafios, simulações ou
              storytelling inspiradores). Exibindo {visibleChannels.length} de {result.channels.length};
              clique em um canal para ver seus vídeos mais relevantes.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {result.channels.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-[13px] leading-relaxed text-muted">
              Nenhum canal foi encontrado pelos critérios de busca atuais. Tente novamente ou
              cadastre concorrentes conhecidos para ampliar o contexto.
            </p>
          ) : (
            <div className="space-y-5">
              {visibleDirectChannels.length > 0 ? (
                <section className="space-y-2.5">
                  <div>
                    <h3 className="font-display text-sm font-semibold text-ink">
                      Concorrentes diretos
                    </h3>
                    <p className="mt-0.5 text-xs text-muted">
                      Canais com proposta editorial e público semelhantes ao canal analisado.
                    </p>
                  </div>
                  {visibleDirectChannels.map((item) => (
                    <ChannelRow
                      key={item.channel_id}
                      channel={item}
                      expanded={expandedChannelId === item.channel_id}
                      onToggle={() =>
                        setExpandedChannelId((current) =>
                          current === item.channel_id ? null : item.channel_id,
                        )
                      }
                      videoById={videoById}
                      channelById={channelById}
                    />
                  ))}
                </section>
              ) : null}
              {visibleFormatChannels.length > 0 ? (
                <section className="space-y-2.5">
                  <div>
                    <h3 className="font-display text-sm font-semibold text-ink">
                      Referências de formato
                    </h3>
                    <p className="mt-0.5 text-xs text-muted">
                      Canais de outros segmentos que usam formatos narrativos, experiências, desafios,
                      simulações ou storytelling para inspirar conteúdos originais.
                    </p>
                  </div>
                  {visibleFormatChannels.map((item) => (
                    <ChannelRow
                      key={item.channel_id}
                      channel={item}
                      expanded={expandedChannelId === item.channel_id}
                      onToggle={() =>
                        setExpandedChannelId((current) =>
                          current === item.channel_id ? null : item.channel_id,
                        )
                      }
                      videoById={videoById}
                      channelById={channelById}
                    />
                  ))}
                </section>
              ) : null}
              {result.channels.length > 10 ? (
                <div className="pt-1 text-center">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setShowAllChannels((current) => !current)}
                  >
                    {showAllChannels
                      ? 'Mostrar menos canais'
                      : `Carregar mais ${result.channels.length - 10} canal(is) já analisado(s)`}
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-brand-300" aria-hidden />
              <CardTitle>Vídeos mais interessantes</CardTitle>
              <Badge tone="neutral">{result.videos.length}</Badge>
            </div>
            <CardDescription>
              Selecionados por relevância editorial combinada com desempenho relativo real (não
              apenas visualizações absolutas).
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {result.videos.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-[13px] leading-relaxed text-muted">
              Nenhum vídeo relevante foi encontrado nos canais candidatos.
            </p>
          ) : (
            <div className="space-y-3">
              {visibleVideos.map((video) => (
                <VideoCard key={video.video_id} video={video} />
              ))}
              {result.videos.length > 15 ? (
                <div className="pt-1 text-center">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setShowAllVideos((current) => !current)}
                  >
                    {showAllVideos
                      ? 'Mostrar menos vídeos'
                      : `Carregar mais ${result.videos.length - 15} vídeo(s) já analisado(s)`}
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </CardContent>
      </Card>

      <details className="rounded-2xl border border-line bg-panel/70">
        <summary className="cursor-pointer list-none px-5 py-4 text-sm font-semibold text-ink-soft">
          Ver análises complementares (temas, formatos, canais pequenos e assuntos pouco explorados)
        </summary>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Tags className="h-4 w-4 text-brand-300" aria-hidden />
              <CardTitle>Temas recorrentes nos vídeos de destaque</CardTitle>
            </div>
            <Badge tone="neutral">{result.themes.length}</Badge>
          </CardHeader>
          <CardContent className="space-y-3">
            {result.themes.length === 0 ? (
              <p className="text-[13px] text-muted">Nenhum tema recorrente foi identificado.</p>
            ) : (
              result.themes.map((theme, index) => (
                <div key={`${theme.name}-${index}`} className="rounded-xl border border-line bg-abyss-900/40 p-4">
                  <h3 className="font-display text-sm font-semibold text-ink">{theme.name}</h3>
                  {theme.why ? <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{theme.why}</p> : null}
                  <EvidenceLinks
                    videoIds={theme.evidence_video_ids}
                    channelIds={theme.evidence_channel_ids}
                    videoById={videoById}
                    channelById={channelById}
                  />
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-brand-300" aria-hidden />
              <CardTitle>Formatos com potencial</CardTitle>
            </div>
            <Badge tone="neutral">{result.formats_with_potential.length}</Badge>
          </CardHeader>
          <CardContent className="space-y-3">
            {result.formats_with_potential.length === 0 ? (
              <p className="text-[13px] text-muted">Nenhum formato com potencial foi identificado.</p>
            ) : (
              result.formats_with_potential.map((item, index) => (
                <div key={`${item.format}-${index}`} className="rounded-xl border border-line bg-abyss-900/40 p-4">
                  <h3 className="font-display text-sm font-semibold text-ink">{item.format}</h3>
                  {item.why ? <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{item.why}</p> : null}
                  <EvidenceLinks
                    videoIds={item.evidence_video_ids}
                    channelIds={[]}
                    videoById={videoById}
                    channelById={channelById}
                  />
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-brand-300" aria-hidden />
              <CardTitle>Canais pequenos com resultados expressivos</CardTitle>
            </div>
            <Badge tone="neutral">{result.small_channels_with_results.length}</Badge>
          </CardHeader>
          <CardContent className="space-y-3">
            {result.small_channels_with_results.length === 0 ? (
              <p className="text-[13px] text-muted">
                Nenhum canal pequeno com resultado expressivo foi destacado nesta análise.
              </p>
            ) : (
              result.small_channels_with_results.map((item, index) => {
                const channelInfo = channelById.get(item.channel_id)
                return (
                  <div key={`${item.channel_id}-${index}`} className="rounded-xl border border-line bg-abyss-900/40 p-4">
                    <h3 className="font-display text-sm font-semibold text-ink">
                      {channelInfo?.title ?? item.channel_id}
                    </h3>
                    {item.why ? <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{item.why}</p> : null}
                    <EvidenceLinks
                      videoIds={item.evidence_video_ids}
                      channelIds={[item.channel_id]}
                      videoById={videoById}
                      channelById={channelById}
                    />
                  </div>
                )
              })
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Lightbulb className="h-4 w-4 text-brand-300" aria-hidden />
              <CardTitle>Assuntos pouco explorados</CardTitle>
            </div>
            <Badge tone="neutral">{result.underexplored_topics.length}</Badge>
          </CardHeader>
          <CardContent className="space-y-3">
            {result.underexplored_topics.length === 0 ? (
              <p className="text-[13px] text-muted">Nenhum assunto pouco explorado foi identificado.</p>
            ) : (
              result.underexplored_topics.map((item, index) => (
                <div key={`${item.topic}-${index}`} className="rounded-xl border border-line bg-abyss-900/40 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-sm font-semibold text-ink">{item.topic}</h3>
                    <BasisBadge value={item.basis} />
                  </div>
                  {item.why ? <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{item.why}</p> : null}
                  <EvidenceLinks
                    videoIds={item.evidence_video_ids}
                    channelIds={item.evidence_channel_ids}
                    videoById={videoById}
                    channelById={channelById}
                  />
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
      </details>

      <Card>
        <CardHeader>
          <div>
            <div className="flex items-center gap-2">
              <Lightbulb className="h-4 w-4 text-brand-300" aria-hidden />
              <CardTitle>Oportunidades de conteúdo original</CardTitle>
              <Badge tone="brand">{result.opportunities.length}</Badge>
            </div>
            <CardDescription>
              Cada oportunidade está associada a vídeos/canais reais e diferencia dados comprovados
              de hipóteses.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {result.opportunities.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-[13px] text-muted">
              Nenhuma oportunidade foi gerada para os dados encontrados.
            </p>
          ) : (
            result.opportunities.map((item, index) => (
              <div key={`${item.title}-${index}`} className="rounded-xl border border-line bg-abyss-900/40 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-[15px] font-semibold text-ink">{item.title}</h3>
                  <BasisBadge value={item.basis} />
                </div>
                {item.why ? <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft">{item.why}</p> : null}
                {item.approaches.length > 0 ? (
                  <div className="mt-3">
                    <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                      Abordagens possíveis
                    </p>
                    <ul className="mt-1.5 space-y-1">
                      {item.approaches.map((approach, approachIndex) => (
                        <li key={`${approach}-${approachIndex}`} className="text-[13px] leading-relaxed text-muted">
                          • {approach}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {item.title_suggestions.length > 0 ? (
                  <div className="mt-3">
                    <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                      Sugestões de títulos
                    </p>
                    <ul className="mt-1.5 space-y-1">
                      {item.title_suggestions.map((suggestion, suggestionIndex) => (
                        <li key={`${suggestion}-${suggestionIndex}`} className="text-[13px] leading-relaxed text-ink-soft">
                          • {suggestion}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                <EvidenceLinks
                  videoIds={item.evidence_video_ids}
                  channelIds={item.evidence_channel_ids}
                  videoById={videoById}
                  channelById={channelById}
                />
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {(result.risks.length > 0 || result.next_data_to_collect.length > 0) ? (
        <div className="grid gap-4 md:grid-cols-2">
          {result.risks.length > 0 ? (
            <Card className="p-5">
              <h3 className="font-display text-sm font-semibold text-ink">Riscos e limitações</h3>
              <ul className="mt-3 space-y-1.5">
                {result.risks.map((item, index) => (
                  <li key={`${item}-${index}`} className="text-[13px] leading-relaxed text-muted">• {item}</li>
                ))}
              </ul>
            </Card>
          ) : null}
          {result.next_data_to_collect.length > 0 ? (
            <Card className="p-5">
              <h3 className="font-display text-sm font-semibold text-ink">Próximos dados a coletar</h3>
              <ul className="mt-3 space-y-1.5">
                {result.next_data_to_collect.map((item, index) => (
                  <li key={`${item}-${index}`} className="text-[13px] leading-relaxed text-muted">• {item}</li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
