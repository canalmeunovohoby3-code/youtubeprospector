import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Clock,
  Eye,
  Flame,
  Lightbulb,
  MessageCircle,
  Radar,
  Tags,
  ThumbsUp,
  TrendingUp,
  Users,
} from 'lucide-react'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { researchKindMeta, researchStatusMeta } from '@/lib/labels'
import { cn, formatDate, formatDateTime } from '@/lib/utils'
import type { ResearchRun } from '@/types/domain'
import { parseRadarResult, type RadarVideo } from '@/types/radar'

const numberFormat = new Intl.NumberFormat('pt-BR')

function formatNumber(value: number | null): string {
  return value === null ? 'Indisponível' : numberFormat.format(value)
}

function formatRatio(value: number | null): string | null {
  if (value === null) return null
  return `${value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}×`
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

function classificationLabel(video: RadarVideo): string {
  if (video.outlier) return 'Fora da curva'
  if (video.views_per_subscriber === null && video.performance_vs_channel_sample === null) {
    return 'Métricas insuficientes para classificar'
  }
  return 'Não classificado como outlier'
}

function EvidenceLinks({
  videoIds,
  urls,
  videoById,
  sourceByUrl,
}: {
  videoIds: string[]
  urls: string[]
  videoById: Map<string, RadarVideo>
  sourceByUrl: Map<string, { title: string | null; url: string }>
}) {
  const links: Array<{ label: string; url: string }> = []
  const seen = new Set<string>()
  for (const id of videoIds) {
    const video = videoById.get(id)
    if (video && !seen.has(video.url)) {
      seen.add(video.url)
      links.push({ label: video.title, url: video.url })
    }
  }
  for (const url of urls) {
    if (seen.has(url)) continue
    const source = sourceByUrl.get(url)
    if (source) {
      seen.add(url)
      links.push({ label: source.title ?? url, url })
    }
  }
  if (links.length === 0) return null
  return (
    <div className="mt-3 border-t border-line/70 pt-2.5">
      <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
        Evidências reais
      </p>
      <ul className="mt-1.5 space-y-1">
        {links.slice(0, 6).map((link) => (
          <li key={link.url}>
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex max-w-full items-start gap-1 text-xs leading-relaxed text-brand-300 transition hover:text-brand-200"
            >
              <span className="truncate">{link.label}</span>
              <ArrowUpRight className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function RadarResultView({ run }: { run: ResearchRun }) {
  const result = parseRadarResult(run.result)
  const kindMeta = researchKindMeta[run.kind] ?? { label: run.kind, tone: 'neutral' as const }
  const statusMeta = researchStatusMeta[run.status] ?? {
    label: run.status,
    tone: 'neutral' as const,
  }
  const videos = result?.videos ?? []
  const outliers = result?.outliers ?? []
  const webSources = result?.web_sources ?? []
  const analysis = result?.analysis ?? null
  const videoById = new Map(videos.map((video) => [video.video_id, video]))
  const sourceByUrl = new Map(webSources.map((source) => [source.url, source]))

  return (
    <div className="animate-fade-up space-y-5">
      <Card className="p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={kindMeta.tone}>{kindMeta.label}</Badge>
          <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
          <span className="text-[11px] text-faint">
            Criada em {formatDateTime(run.created_at)}
            {run.completed_at ? ` · Concluída em ${formatDateTime(run.completed_at)}` : ''}
          </span>
          {run.model ? (
            <span className="ml-auto font-mono text-[10px] text-faint">{run.model}</span>
          ) : null}
        </div>
        <h2 className="mt-3 font-display text-lg font-semibold tracking-[-0.01em] text-ink">
          {run.query}
        </h2>

        {run.error_message ? (
          <Alert tone="danger" title="A pesquisa falhou" className="mt-4">
            {run.error_message}
          </Alert>
        ) : null}

        {run.summary ? (
          <div className="mt-4 rounded-xl border border-line bg-abyss-900/40 p-4">
            <p className="text-[10px] font-semibold tracking-[0.14em] text-brand-400 uppercase">
              Resumo interpretativo
            </p>
            <p className="mt-1.5 text-[13px] leading-relaxed whitespace-pre-wrap text-ink-soft">
              {run.summary}
            </p>
          </div>
        ) : null}

        {result?.no_results ? (
          <Alert tone="info" className="mt-4">
            Nenhum vídeo ou fonte web foi encontrado nas integrações para esta consulta. Nenhuma
            oportunidade foi gerada para evitar especulação sem dados reais.
          </Alert>
        ) : null}

        {result?.warnings?.length ? (
          <div className="mt-4 space-y-2">
            {result.warnings.map((warning) => (
              <Alert key={warning} tone="warning">
                {warning}
              </Alert>
            ))}
          </div>
        ) : null}

        {result?.criteria.description ? (
          <p className="mt-4 text-[11px] leading-relaxed text-faint">
            <span className="font-medium text-muted">Critérios de “fora da curva”:</span>{' '}
            {result.criteria.description}
          </p>
        ) : null}
      </Card>

      {analysis ? (
        <>
          {analysis.themes.length > 0 ? (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Radar className="h-4 w-4 text-brand-300" aria-hidden />
                  <CardTitle>Temas e subnichos identificados</CardTitle>
                </div>
                <Badge tone="neutral">{analysis.themes.length}</Badge>
              </CardHeader>
              <CardContent className="grid gap-3 md:grid-cols-2">
                {analysis.themes.map((theme, index) => (
                  <div
                    key={`${theme.name}-${index}`}
                    className="rounded-xl border border-line bg-abyss-900/40 p-4"
                  >
                    <h3 className="font-display text-sm font-semibold text-ink">{theme.name}</h3>
                    {theme.why ? (
                      <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{theme.why}</p>
                    ) : null}
                    <EvidenceLinks
                      videoIds={theme.evidence_video_ids}
                      urls={theme.evidence_urls}
                      videoById={videoById}
                      sourceByUrl={sourceByUrl}
                    />
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}

          {analysis.keywords.length > 0 ? (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Tags className="h-4 w-4 text-brand-300" aria-hidden />
                  <CardTitle>Palavras-chave e variações</CardTitle>
                </div>
                <Badge tone="neutral">{analysis.keywords.length}</Badge>
              </CardHeader>
              <CardContent className="grid gap-3 md:grid-cols-2">
                {analysis.keywords.map((keyword, index) => (
                  <div
                    key={`${keyword.term}-${index}`}
                    className="rounded-xl border border-line bg-abyss-900/40 p-4"
                  >
                    <p className="font-mono text-[13px] font-medium text-brand-200">
                      {keyword.term}
                    </p>
                    {keyword.intent ? (
                      <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">
                        <span className="text-faint">Intenção:</span> {keyword.intent}
                      </p>
                    ) : null}
                    {keyword.opportunity ? (
                      <p className="mt-1.5 text-xs leading-relaxed text-muted">
                        <span className="text-faint">Oportunidade:</span> {keyword.opportunity}
                      </p>
                    ) : null}
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}

          {analysis.opportunities.length > 0 ? (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Lightbulb className="h-4 w-4 text-brand-300" aria-hidden />
                  <CardTitle>Oportunidades identificadas</CardTitle>
                </div>
                <Badge tone="brand">{analysis.opportunities.length}</Badge>
              </CardHeader>
              <CardContent className="space-y-3">
                {analysis.opportunities.map((opportunity, index) => (
                  <div
                    key={`${opportunity.title}-${index}`}
                    className="rounded-xl border border-line bg-abyss-900/40 p-4"
                  >
                    <h3 className="font-display text-[15px] font-semibold text-ink">
                      {opportunity.title}
                    </h3>
                    {opportunity.why ? (
                      <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft">
                        {opportunity.why}
                      </p>
                    ) : null}

                    {opportunity.approaches.length > 0 ? (
                      <div className="mt-3">
                        <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                          Abordagens possíveis
                        </p>
                        <ul className="mt-1.5 space-y-1">
                          {opportunity.approaches.map((approach, approachIndex) => (
                            <li
                              key={`${approach}-${approachIndex}`}
                              className="flex gap-2 text-[13px] leading-relaxed text-muted"
                            >
                              <span className="text-brand-400">•</span>
                              <span>{approach}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {opportunity.title_suggestions.length > 0 ? (
                      <div className="mt-3">
                        <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                          Sugestões de títulos
                        </p>
                        <ul className="mt-1.5 space-y-1">
                          {opportunity.title_suggestions.map((suggestion, suggestionIndex) => (
                            <li
                              key={`${suggestion}-${suggestionIndex}`}
                              className="text-[13px] leading-relaxed text-ink-soft"
                            >
                              {suggestion}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    <EvidenceLinks
                      videoIds={opportunity.evidence_video_ids}
                      urls={[]}
                      videoById={videoById}
                      sourceByUrl={sourceByUrl}
                    />
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}

          {analysis.risks.length > 0 || analysis.next_data_to_collect.length > 0 ? (
            <div className="grid gap-4 md:grid-cols-2">
              {analysis.risks.length > 0 ? (
                <Card className="p-5">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-warning" aria-hidden />
                    <h3 className="font-display text-sm font-semibold text-ink">
                      Riscos e limitações
                    </h3>
                  </div>
                  <ul className="mt-3 space-y-1.5">
                    {analysis.risks.map((risk, index) => (
                      <li key={`${risk}-${index}`} className="text-[13px] leading-relaxed text-muted">
                        • {risk}
                      </li>
                    ))}
                  </ul>
                </Card>
              ) : null}
              {analysis.next_data_to_collect.length > 0 ? (
                <Card className="p-5">
                  <div className="flex items-center gap-2">
                    <BarChart3 className="h-4 w-4 text-brand-300" aria-hidden />
                    <h3 className="font-display text-sm font-semibold text-ink">
                      Próximos dados a coletar
                    </h3>
                  </div>
                  <ul className="mt-3 space-y-1.5">
                    {analysis.next_data_to_collect.map((item, index) => (
                      <li key={`${item}-${index}`} className="text-[13px] leading-relaxed text-muted">
                        • {item}
                      </li>
                    ))}
                  </ul>
                </Card>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}

      <Card>
        <CardHeader>
          <div>
            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-brand-300" aria-hidden />
              <CardTitle>Vídeos coletados</CardTitle>
              <Badge tone="neutral">{videos.length}</Badge>
            </div>
            <p className="mt-1 text-xs text-muted">
              Dados públicos reais da YouTube Data API v3. {outliers.length} vídeo(s) atenderam aos
              critérios de “fora da curva”.
            </p>
          </div>
        </CardHeader>
        <CardContent>
          {videos.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-[13px] leading-relaxed text-muted">
              Nenhum vídeo retornado pela YouTube Data API v3 para esta consulta.
            </p>
          ) : (
            <div className="space-y-3">
              {videos.map((video) => {
                const duration = formatDuration(video.duration_seconds)
                const viewsPerSubscriber = formatRatio(video.views_per_subscriber)
                const vsChannel = formatRatio(video.performance_vs_channel_sample)
                return (
                  <article
                    key={video.video_id}
                    className={cn(
                      'rounded-xl border p-4 transition-colors',
                      video.outlier
                        ? 'border-success/25 bg-success/[0.04]'
                        : 'border-line bg-abyss-900/30',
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
                          <Badge tone={video.outlier ? 'success' : 'neutral'}>
                            {classificationLabel(video)}
                          </Badge>
                          {video.is_small_channel ? (
                            <Badge tone="brand">Canal pequeno</Badge>
                          ) : null}
                          {video.hidden_subscriber_count ? (
                            <Badge tone="neutral">Inscritos ocultos no YouTube</Badge>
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
                          {video.channel_url ? (
                            <a
                              href={video.channel_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-ink-soft transition hover:text-brand-200"
                            >
                              {video.channel_title}
                            </a>
                          ) : (
                            video.channel_title
                          )}
                          {video.published_at ? ` · publicado em ${formatDate(video.published_at)}` : ''}
                        </p>

                        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted">
                          <span className="inline-flex items-center gap-1.5">
                            <Eye className="h-3.5 w-3.5 text-faint" aria-hidden />
                            Visualizações:{' '}
                            <span className="text-ink-soft tabular-nums">
                              {formatNumber(video.view_count)}
                            </span>
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <Users className="h-3.5 w-3.5 text-faint" aria-hidden />
                            Inscritos:{' '}
                            <span className="text-ink-soft tabular-nums">
                              {formatNumber(video.subscriber_count)}
                            </span>
                          </span>
                          {video.like_count !== null ? (
                            <span className="inline-flex items-center gap-1.5">
                              <ThumbsUp className="h-3.5 w-3.5 text-faint" aria-hidden />
                              Curtidas:{' '}
                              <span className="text-ink-soft tabular-nums">
                                {formatNumber(video.like_count)}
                              </span>
                            </span>
                          ) : null}
                          {video.comment_count !== null ? (
                            <span className="inline-flex items-center gap-1.5">
                              <MessageCircle className="h-3.5 w-3.5 text-faint" aria-hidden />
                              Comentários:{' '}
                              <span className="text-ink-soft tabular-nums">
                                {formatNumber(video.comment_count)}
                              </span>
                            </span>
                          ) : null}
                          {duration ? (
                            <span className="inline-flex items-center gap-1.5">
                              <Clock className="h-3.5 w-3.5 text-faint" aria-hidden />
                              Duração: <span className="text-ink-soft tabular-nums">{duration}</span>
                            </span>
                          ) : null}
                        </div>

                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                          <span>
                            Views/inscritos:{' '}
                            <span className="text-ink-soft tabular-nums">
                              {viewsPerSubscriber ?? 'indisponível'}
                            </span>
                          </span>
                          <span>
                            vs. mediana do próprio canal:{' '}
                            <span className="text-ink-soft tabular-nums">
                              {vsChannel ?? 'indisponível'}
                            </span>
                            {video.channel_sample_size >= 2
                              ? ` (amostra de ${video.channel_sample_size} vídeo(s) do canal)`
                              : ''}
                          </span>
                        </div>

                        {video.outlier_reasons.length > 0 ? (
                          <ul className="mt-2 space-y-1">
                            {video.outlier_reasons.map((reason, index) => (
                              <li
                                key={`${reason}-${index}`}
                                className="flex gap-2 text-xs leading-relaxed text-success"
                              >
                                <TrendingUp className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                                <span>{reason}</span>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Fontes e links dos dados</CardTitle>
            <p className="mt-1 text-xs text-muted">
              Origens reais consultadas nesta pesquisa.
            </p>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-line bg-abyss-900/40 p-3.5">
              <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                YouTube Data API v3
              </p>
              <p className="mt-1 text-sm text-ink-soft">
                {result?.sources_summary.youtube_videos ?? videos.length} vídeo(s) coletado(s)
              </p>
            </div>
            <div className="rounded-xl border border-line bg-abyss-900/40 p-3.5">
              <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                Firecrawl
              </p>
              <p className="mt-1 text-sm text-ink-soft">
                {result?.sources_summary.firecrawl_sources ?? webSources.length} fonte(s) web
              </p>
            </div>
            <div className="rounded-xl border border-line bg-abyss-900/40 p-3.5">
              <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                DeepSeek
              </p>
              <p className="mt-1 text-sm text-ink-soft">
                {result?.sources_summary.deepseek_used
                  ? `Interpretação gerada (${result.sources_summary.deepseek_model ?? run.model ?? 'modelo configurado'})`
                  : 'Não utilizada nesta pesquisa'}
              </p>
            </div>
          </div>

          {webSources.length > 0 ? (
            <div>
              <p className="text-[10px] font-semibold tracking-[0.14em] text-brand-400 uppercase">
                Fontes web complementares (Firecrawl)
              </p>
              <ul className="mt-2 space-y-2">
                {webSources.map((source) => (
                  <li key={source.url} className="rounded-xl border border-line bg-abyss-900/40 p-3.5">
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-start gap-1 text-[13px] font-medium text-brand-300 transition hover:text-brand-200"
                    >
                      <span>{source.title ?? source.url}</span>
                      <ArrowUpRight className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                    </a>
                    <p className="mt-1 truncate font-mono text-[10px] text-faint">{source.url}</p>
                    {source.description ? (
                      <p className="mt-1.5 text-xs leading-relaxed text-muted">
                        {source.description}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-xs leading-relaxed text-faint">
              Nenhuma fonte web complementar foi retornada pelo Firecrawl nesta pesquisa.
            </p>
          )}

          {videos.length > 0 ? (
            <details className="rounded-xl border border-line bg-abyss-900/40">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-medium text-ink-soft">
                Links dos vídeos coletados ({videos.length})
                <span className="text-faint">▾</span>
              </summary>
              <ul className="space-y-1 border-t border-line/70 p-3.5">
                {videos.map((video) => (
                  <li key={video.video_id}>
                    <a
                      href={video.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-start gap-1 text-xs leading-relaxed text-brand-300 transition hover:text-brand-200"
                    >
                      <span className="truncate">{video.title}</span>
                      <ArrowUpRight className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
                    </a>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </CardContent>
      </Card>
    </div>
  )
}
