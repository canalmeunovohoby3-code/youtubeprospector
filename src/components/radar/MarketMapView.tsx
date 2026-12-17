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
              <span className="font-medium text-brand-300">Por que é semelhante:</span>{' '}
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
  const segment = result.segment
  const channel = result.channel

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
                <Badge tone="brand">{segment.confidence === 'alta' ? 'Confiança alta' : segment.confidence === 'baixa' ? 'Confiança baixa' : 'Confiança média'}</Badge>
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
            <Badge tone="neutral">{result.videos.length} vídeo(s)</Badge>
            <Badge tone="brand">{result.opportunities.length} oportunidade(s)</Badge>
          </div>
        </div>

        {result.warnings.length > 0 ? (
          <div className="mt-4 space-y-2">
            {result.warnings.map((warning, index) => (
              <Alert key={`${warning}-${index}`} tone="warning">
                {warning}
              </Alert>
            ))}
          </div>
        ) : null}

        {run.summary ? (
          <div className="mt-4 rounded-xl border border-line bg-abyss-900/40 p-4">
            <p className="text-[10px] font-semibold tracking-[0.14em] text-brand-400 uppercase">
              Resumo editorial
            </p>
            <p className="mt-1.5 text-[13px] leading-relaxed whitespace-pre-wrap text-ink-soft">
              {run.summary}
            </p>
          </div>
        ) : null}
      </Card>

      <Card>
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
          {segment.evidence.length > 0 ? (
            <div className="border-t border-line/70 pt-3">
              <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                Evidências observadas no canal
              </p>
              <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-muted">
                {segment.evidence.map((item, index) => (
                  <li key={`${item}-${index}`}>• {item}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {segment.search_queries.length > 0 ? (
            <p className="text-[11px] leading-relaxed text-faint">
              Consultas usadas na descoberta: {segment.search_queries.map((query) => `"${query}"`).join(' · ')}
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <div className="flex items-center gap-2">
              <Radar className="h-4 w-4 text-brand-300" aria-hidden />
              <CardTitle>Canais semelhantes</CardTitle>
              <Badge tone="neutral">{result.channels.length}</Badge>
            </div>
            <CardDescription>
              Ordenados por relevância editorial e desempenho relativo. Clique em um canal para ver
              seus vídeos mais relevantes.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {result.channels.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-[13px] leading-relaxed text-muted">
              Nenhum canal semelhante foi encontrado pelos critérios de busca atuais. Tente novamente
              ou cadastre concorrentes conhecidos para ampliar o contexto.
            </p>
          ) : (
            <div className="space-y-2.5">
              {visibleChannels.map((item) => (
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
              {result.channels.length > 10 ? (
                <div className="pt-1 text-center">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setShowAllChannels((current) => !current)}
                  >
                    {showAllChannels
                      ? 'Mostrar menos canais'
                      : `Mostrar mais ${result.channels.length - 10} canal(is)`}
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
                      : `Mostrar mais ${result.videos.length - 15} vídeo(s)`}
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </CardContent>
      </Card>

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
