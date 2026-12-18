import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Eye,
  ExternalLink,
  Flame,
  Lightbulb,
  Radar,
  Send,
  Sparkles,
  Tags,
  TrendingUp,
  Users,
} from 'lucide-react'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Field, Select } from '@/components/ui/Field'
import { useToast } from '@/components/ui/useToast'
import { researchKindMeta, researchStatusMeta } from '@/lib/labels'
import { formatDate, formatDateTime, getErrorMessage } from '@/lib/utils'
import { generateIdeaFromRecommendation, generateIdeaFromReference } from '@/services/integrations/ideaLab'
import type { ResearchRun } from '@/types/domain'
import {
  parseRadarResult,
  type RadarChannel,
  type RadarChannelStage,
  type RadarPerformanceLevel,
  type RadarRecommendation,
  type RadarRelevance,
  type RadarVideo,
} from '@/types/radar'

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

const stageMeta: Record<RadarChannelStage, { label: string; tone: 'neutral' | 'brand' }> = {
  novo: { label: 'Canal novo', tone: 'brand' },
  pequeno: { label: 'Canal pequeno', tone: 'brand' },
  medio: { label: 'Canal médio', tone: 'neutral' },
  estabelecido: { label: 'Canal estabelecido', tone: 'neutral' },
  indefinido: { label: 'Tamanho indisponível', tone: 'neutral' },
}

const relevanceMeta: Record<RadarRelevance, { label: string; tone: 'success' | 'warning' | 'neutral' }> = {
  alta: { label: 'Relevância alta', tone: 'success' },
  media: { label: 'Relevância média', tone: 'warning' },
  baixa: { label: 'Relevância baixa', tone: 'neutral' },
}

const performanceMeta: Record<RadarPerformanceLevel, { label: string; tone: 'success' | 'brand' | 'neutral' | 'warning' }> = {
  excepcional: { label: 'Desempenho excepcional', tone: 'success' },
  acima_do_habitual: { label: 'Acima do habitual', tone: 'brand' },
  dentro_do_padrao: { label: 'Dentro do padrão', tone: 'neutral' },
  abaixo_do_habitual: { label: 'Abaixo do habitual', tone: 'warning' },
  dados_insuficientes: { label: 'Dados insuficientes', tone: 'neutral' },
}

const referenceMeta: Record<string, { label: string; tone: 'brand' | 'neutral' | 'success' }> = {
  direct_competitor: { label: 'Concorrente direto', tone: 'brand' },
  format_reference: { label: 'Referência de formato', tone: 'neutral' },
  adjacent: { label: 'Canal adjacente', tone: 'success' },
}

const recommendationPriorityMeta: Record<
  RadarRecommendation['priority'],
  { label: string; tone: 'success' | 'brand' | 'warning' }
> = {
  alta_prioridade: { label: 'Alta prioridade', tone: 'success' },
  boa_oportunidade: { label: 'Boa oportunidade', tone: 'brand' },
  oportunidade_experimental: { label: 'Oportunidade experimental', tone: 'warning' },
}

const recommendationTypeLabel: Record<RadarRecommendation['opportunity_type'], string> = {
  tema_validado: 'Tema validado',
  fora_da_curva: 'Vídeo fora da curva',
  tendencia_emergente: 'Tendência emergente',
  lacuna_de_conteudo: 'Lacuna de conteúdo',
  novo_angulo: 'Novo ângulo',
  oportunidade_de_formato: 'Oportunidade de formato',
  adaptacao: 'Adaptação de outro segmento',
}

const recommendationScoreLabels: Array<{
  key: keyof RadarRecommendation['scores']
  label: string
}> = [
  { key: 'editorial_relevance', label: 'Relevância editorial' },
  { key: 'audience_interest', label: 'Interesse do público' },
  { key: 'differentiation', label: 'Diferenciação' },
  { key: 'production_viability', label: 'Viabilidade de produção' },
  { key: 'analysis_confidence', label: 'Confiança da análise' },
]

function scoreTone(level: 'alta' | 'media' | 'baixa'): 'success' | 'warning' | 'neutral' {
  return level === 'alta' ? 'success' : level === 'media' ? 'warning' : 'neutral'
}

function RecommendationCard({
  recommendation,
  sending,
  onSend,
}: {
  recommendation: RadarRecommendation
  sending: boolean
  onSend: (recommendation: RadarRecommendation) => void
}) {
  const priority = recommendationPriorityMeta[recommendation.priority]
  const potential = recommendation.estimated_potential
  const potentialLabel =
    potential.level === 'alto'
      ? 'Potencial alto'
      : potential.level === 'medio'
        ? 'Potencial médio'
        : 'Experimental / hipótese'
  const channelRefs = recommendation.references.channels
  const videoRefs = recommendation.references.videos

  return (
    <article className="rounded-2xl border border-brand-400/20 bg-abyss-900/40 p-4">
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone={priority.tone}>{priority.label}</Badge>
        <Badge tone="neutral">{recommendationTypeLabel[recommendation.opportunity_type]}</Badge>
        <Badge tone={scoreTone(potential.confidence)}>Confiança {potential.confidence}</Badge>
        <Badge tone="brand">{potentialLabel}</Badge>
        <span className="text-[11px] text-faint">
          {videoRefs.length} vídeo(s) · {channelRefs.length} canal(is) de referência
        </span>
      </div>

      <h3 className="mt-2.5 font-display text-base leading-snug font-semibold tracking-[-0.01em] text-ink">
        {recommendation.suggested_title}
      </h3>
      <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft">{recommendation.idea}</p>
      {recommendation.why_it_can_work ? (
        <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-muted">
          <span className="font-medium text-ink-soft">Por que pode funcionar:</span>{' '}
          {recommendation.why_it_can_work}
        </p>
      ) : null}

      <details className="mt-3 rounded-xl border border-line bg-panel/40">
        <summary className="cursor-pointer list-none px-3 py-2 text-[11px] font-medium text-ink-soft">
          Ver análise completa, notas, adequação e referências
        </summary>
        <div className="space-y-3 border-t border-line/70 p-3">
          <div className="grid gap-2 text-xs leading-relaxed md:grid-cols-2">
            {recommendation.channel_fit ? (
              <div>
                <p className="text-[10px] tracking-wide text-faint uppercase">Adequação ao canal</p>
                <p className="mt-0.5 text-ink-soft">{recommendation.channel_fit}</p>
              </div>
            ) : null}
            {recommendation.differential ? (
              <div>
                <p className="text-[10px] tracking-wide text-faint uppercase">Diferencial / abordagem original</p>
                <p className="mt-0.5 text-ink-soft">{recommendation.differential}</p>
              </div>
            ) : null}
          </div>

          {recommendation.opportunity_signals.length > 0 ? (
            <div>
              <p className="text-[10px] font-semibold tracking-[0.14em] text-brand-400 uppercase">Sinais de oportunidade</p>
              <ul className="mt-1.5 flex flex-wrap gap-1.5">
                {recommendation.opportunity_signals.map((signal, index) => (
                  <li key={`${signal}-${index}`} className="rounded-lg border border-line bg-overlay-2 px-2 py-0.5 text-[11px] leading-relaxed text-ink-soft">
                    {signal}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-2 rounded-xl border border-line bg-abyss-900/40 p-2.5 sm:grid-cols-5">
            {recommendationScoreLabels.map((item) => {
              const level = recommendation.scores[item.key]
              return (
                <div key={item.key}>
                  <p className="text-[10px] tracking-wide text-faint uppercase">{item.label}</p>
                  <div className="mt-1">
                    <Badge tone={scoreTone(level)}>{level}</Badge>
                  </div>
                </div>
              )
            })}
          </div>

          <p className="rounded-xl border border-line/70 bg-overlay-2/40 px-3 py-2 text-xs leading-relaxed text-muted">
            <span className="font-medium text-ink-soft">Potencial estimado ({potential.level}):</span>{' '}
            {potential.justification} Avaliação qualitativa baseada nos dados reais desta pesquisa; sem promessa de visualizações.
          </p>

          <div className="grid gap-3 lg:grid-cols-2">
            {videoRefs.length > 0 ? (
              <div>
                <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                  Vídeos de referência ({videoRefs.length})
                </p>
                <ul className="mt-1.5 space-y-1.5">
                  {videoRefs.map((video) => (
                    <li key={video.video_id} className="flex gap-2 rounded-xl border border-line bg-panel/40 p-2">
                      {video.thumbnail_url ? (
                        <a href={video.url} target="_blank" rel="noopener noreferrer" className="shrink-0">
                          <img src={video.thumbnail_url} alt="" loading="lazy" className="h-10 w-16 rounded-md border border-line object-cover" />
                        </a>
                      ) : null}
                      <div className="min-w-0 flex-1">
                        <a href={video.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-start gap-1 text-[11px] leading-snug font-medium text-ink-soft hover:text-brand-200">
                          <span className="line-clamp-2">{video.title}</span>
                          <ArrowUpRight className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
                        </a>
                        <p className="mt-0.5 text-[10px] text-muted">
                          {video.channel_title}
                          {video.view_count !== null ? ` · ${formatNumber(video.view_count)} views` : ''}
                          {video.subscriber_count !== null ? ` · ${formatNumber(video.subscriber_count)} inscritos` : ''}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {channelRefs.length > 0 ? (
              <div>
                <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                  Canais de referência ({channelRefs.length})
                </p>
                <ul className="mt-1.5 space-y-1.5">
                  {channelRefs.map((channel) => (
                    <li key={channel.channel_id} className="flex gap-2 rounded-xl border border-line bg-panel/40 p-2">
                      {channel.thumbnail_url ? (
                        <a href={channel.url} target="_blank" rel="noopener noreferrer" className="shrink-0">
                          <img src={channel.thumbnail_url} alt="" loading="lazy" className="h-9 w-9 rounded-full border border-line object-cover" />
                        </a>
                      ) : null}
                      <div className="min-w-0 flex-1">
                        <a href={channel.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-start gap-1 text-[11px] leading-snug font-medium text-ink-soft hover:text-brand-200">
                          <span className="truncate">{channel.title}</span>
                          <ArrowUpRight className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
                        </a>
                        <p className="mt-0.5 text-[10px] text-muted">
                          {referenceMeta[channel.classification]?.label ?? channel.classification} · confiança {channel.confidence}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </div>
      </details>

      <div className="mt-3 flex justify-end">
        <Button
          size="sm"
          className="text-[11px] font-semibold tracking-wide"
          onClick={() => void onSend(recommendation)}
          loading={sending}
          disabled={sending}
        >
          {!sending ? <Send className="h-3.5 w-3.5" aria-hidden /> : null}
          ENVIAR PARA O LABORATÓRIO DE IDEIAS
        </Button>
      </div>
    </article>
  )
}

function ChannelCard({ channel }: { channel: RadarChannel }) {
  const ref = referenceMeta[channel.classification] ?? referenceMeta.format_reference
  const stage = stageMeta[channel.channel_stage]
  const confidenceTone =
    channel.confidence === 'alta' ? 'success' : channel.confidence === 'media' ? 'brand' : 'warning'
  return (
    <Card className="flex flex-col p-4">
      <div className="flex items-start gap-3">
        {channel.thumbnail_url ? (
          <a href={channel.url} target="_blank" rel="noopener noreferrer" className="shrink-0">
            <img
              src={channel.thumbnail_url}
              alt=""
              loading="lazy"
              className="h-14 w-14 rounded-full border border-line object-cover"
            />
          </a>
        ) : (
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-line bg-abyss-900 text-faint">
            <Users className="h-5 w-5" aria-hidden />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={ref.tone}>{ref.label}</Badge>
            <Badge tone={confidenceTone}>Confiança {channel.confidence}</Badge>
            <Badge tone={stage.tone}>{stage.label}</Badge>
          </div>
          <a
            href={channel.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1.5 inline-flex items-start gap-1 font-display text-sm leading-snug font-semibold text-ink transition hover:text-brand-200"
          >
            <span>{channel.title}</span>
            <ArrowUpRight className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
          </a>
          <p className="mt-0.5 truncate text-[11px] text-faint">
            {channel.handle ?? channel.channel_id} · {channel.url}
          </p>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-line bg-abyss-900/40 p-2.5 text-xs">
        <div>
          <p className="text-[10px] tracking-wide text-faint uppercase">Inscritos</p>
          <p className="mt-0.5 font-medium text-ink-soft tabular-nums">
            {channel.hidden_subscriber_count ? 'oculto' : formatNumber(channel.subscriber_count)}
          </p>
        </div>
        <div>
          <p className="text-[10px] tracking-wide text-faint uppercase">Vídeos</p>
          <p className="mt-0.5 font-medium text-ink-soft tabular-nums">{formatNumber(channel.video_count)}</p>
        </div>
        <div>
          <p className="text-[10px] tracking-wide text-faint uppercase">Views totais</p>
          <p className="mt-0.5 font-medium text-ink-soft tabular-nums">{formatNumber(channel.view_count)}</p>
        </div>
      </div>
      {channel.relation_summary ? (
        <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-muted">
          <span className="font-medium text-ink-soft">Relação editorial:</span> {channel.relation_summary}
        </p>
      ) : null}
      <details className="mt-2 rounded-xl border border-line bg-abyss-900/30">
        <summary className="cursor-pointer list-none px-3 py-2 text-[11px] font-medium text-ink-soft">
          Ver justificativa e detalhes
        </summary>
        <div className="space-y-1 border-t border-line/70 px-3 py-2.5 text-[11px] leading-relaxed text-muted">
          {channel.relation_summary ? (
            <p>
              <span className="font-medium text-ink-soft">Justificativa:</span> {channel.relation_summary}
            </p>
          ) : null}
          {channel.detected_niche ? (
            <p>
              <span className="font-medium text-ink-soft">Nicho detectado:</span> {channel.detected_niche}
            </p>
          ) : null}
          {channel.detected_formats.length > 0 ? (
            <p>
              <span className="font-medium text-ink-soft">Formatos:</span>{' '}
              {channel.detected_formats.join(', ')}
            </p>
          ) : null}
          {channel.sample_video_titles.length > 0 ? (
            <p>
              <span className="font-medium text-ink-soft">Amostra de vídeos:</span>{' '}
              {channel.sample_video_titles.slice(0, 4).join(' · ')}
            </p>
          ) : null}
        </div>
      </details>
    </Card>
  )
}

function IndicatorBadge({ video }: { video: RadarVideo }) {
  const meta =
    video.opportunity_indicator === 'alta'
      ? { label: 'Oportunidade alta', tone: 'success' as const }
      : video.opportunity_indicator === 'media'
        ? { label: 'Oportunidade média', tone: 'warning' as const }
        : { label: 'Oportunidade baixa', tone: 'neutral' as const }
  return <Badge tone={meta.tone}>{meta.label}</Badge>
}

function RadarVideoCard({
  video,
  sending,
  onSend,
}: {
  video: RadarVideo
  sending: boolean
  onSend: (video: RadarVideo) => void
}) {
  const duration = formatDuration(video.duration_seconds)
  const viewsPerSubscriber = formatRatio(video.views_per_subscriber)
  const vsChannel = formatRatio(video.performance_vs_channel_sample)
  const strengths =
    video.strengths.length > 0
      ? video.strengths.slice(0, 4)
      : video.outlier_reasons.length > 0
        ? video.outlier_reasons.slice(0, 3)
        : video.attention_reason
          ? [video.attention_reason]
          : ['Métricas públicas reais coletadas; sem sinal forte de outlier.']
  const reason =
    video.attention_reason ||
    video.relevance_reason ||
    video.outlier_reasons[0] ||
    ''
  const stage = stageMeta[video.channel_stage]
  const relMeta = relevanceMeta[video.relevance]
  const perfMeta = performanceMeta[video.performance_level]
  const refMeta = video.reference_type ? referenceMeta[video.reference_type] : null

  return (
    <Card className="flex flex-col overflow-hidden p-0">
      <a
        href={video.url}
        target="_blank"
        rel="noopener noreferrer"
        className="relative block aspect-video w-full overflow-hidden bg-abyss-900"
        aria-label={`Abrir vídeo ${video.title} no YouTube`}
      >
        {video.thumbnail_url ? (
          <img
            src={video.thumbnail_url}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover transition duration-300 hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-faint">
            <Flame className="h-10 w-10" aria-hidden />
          </div>
        )}
        <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5">
          <Badge tone={relMeta.tone}>{relMeta.label}</Badge>
          <IndicatorBadge video={video} />
          {video.outlier ? <Badge tone="success">Fora da curva</Badge> : null}
        </div>
        {duration ? (
          <span className="absolute right-2.5 bottom-2.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[11px] font-medium text-white tabular-nums">
            {duration}
          </span>
        ) : null}
      </a>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={relMeta.tone}>{relMeta.label}</Badge>
          <Badge tone={perfMeta.tone}>{perfMeta.label}</Badge>
          {refMeta ? <Badge tone={refMeta.tone}>{refMeta.label}</Badge> : null}
          <Badge tone={stage.tone}>{stage.label}</Badge>
          {video.growth_status === 'crescendo' ? (
            <Badge tone="success">
              Em crescimento{video.growth_multiplier !== null ? ` ${video.growth_multiplier.toLocaleString('pt-BR')}×` : ''}
            </Badge>
          ) : null}
          {video.hidden_subscriber_count ? <Badge tone="neutral">Inscritos ocultos</Badge> : null}
          {video.niche ? <Badge tone="neutral">{video.niche}</Badge> : null}
          {video.subniche ? <Badge tone="neutral">{video.subniche}</Badge> : null}
        </div>

        <a
          href={video.url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2.5 inline-flex items-start gap-1 font-display text-base leading-snug font-semibold text-ink transition hover:text-brand-200"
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
              className="font-medium text-ink-soft transition hover:text-brand-200"
            >
              {video.channel_title}
            </a>
          ) : (
            <span className="font-medium text-ink-soft">{video.channel_title}</span>
          )}
          {video.published_at ? ` · publicado em ${formatDate(video.published_at)}` : ''}
          {duration ? ` · duração ${duration}` : ''}
        </p>

        <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-line bg-abyss-900/40 p-3 text-xs sm:grid-cols-4">
          <div>
            <p className="flex items-center gap-1 text-[10px] tracking-wide text-faint uppercase">
              <Eye className="h-3 w-3" aria-hidden /> Visualizações
            </p>
            <p className="mt-0.5 font-medium text-ink-soft tabular-nums">{formatNumber(video.view_count)}</p>
          </div>
          <div>
            <p className="flex items-center gap-1 text-[10px] tracking-wide text-faint uppercase">
              <Users className="h-3 w-3" aria-hidden /> Inscritos
            </p>
            <p className="mt-0.5 font-medium text-ink-soft tabular-nums">
              {video.hidden_subscriber_count ? 'oculto' : formatNumber(video.subscriber_count)}
            </p>
          </div>
          <div>
            <p className="text-[10px] tracking-wide text-faint uppercase">Views/inscritos</p>
            <p className="mt-0.5 font-medium text-ink-soft tabular-nums">{viewsPerSubscriber ?? '—'}</p>
          </div>
          <div>
            <p className="text-[10px] tracking-wide text-faint uppercase">vs. mediana do canal</p>
            <p className="mt-0.5 font-medium text-ink-soft tabular-nums">
              {vsChannel ?? '—'}
              {video.channel_sample_size > 0 ? (
                <span className="ml-1 font-normal text-faint">({video.channel_sample_size})</span>
              ) : null}
            </p>
          </div>
        </div>

        {reason ? (
          <p className="mt-2.5 line-clamp-3 rounded-xl border border-line/70 bg-overlay-2/40 px-3 py-2 text-xs leading-relaxed text-muted">
            <span className="font-medium text-ink-soft">Motivo da seleção:</span>{' '}
            {reason}
          </p>
        ) : null}

        <details className="mt-2.5 rounded-xl border border-line bg-abyss-900/30">
          <summary className="cursor-pointer list-none px-3 py-2 text-[11px] font-medium text-ink-soft">
            Ver justificativa e pontos fortes
          </summary>
          <div className="space-y-2 border-t border-line/70 px-3 py-2.5 text-[11px] leading-relaxed text-muted">
            {strengths.length > 0 ? (
              <div>
                <p className="text-[10px] tracking-wide text-faint uppercase">Por que chamou atenção</p>
                <ul className="mt-1 space-y-1">
                  {strengths.map((item, index) => (
                    <li key={`${item}-${index}`}>• {item}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {video.relevance_reason ? (
              <p>
                <span className="font-medium text-ink-soft">Relevância editorial:</span>{' '}
                {video.relevance_reason}
                {video.editorial_fit ? ` · ${video.editorial_fit}` : ''}
              </p>
            ) : null}
            {video.outlier_reasons.length > 0 ? (
              <p className="flex items-start gap-1.5 text-success">
                <TrendingUp className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>{video.outlier_reasons.join(' · ')}</span>
              </p>
            ) : null}
            <p className="text-faint">
              {video.views_per_day !== null
                ? `Views/dia: ${formatNumber(Math.round(video.views_per_day))} · `
                : ''}
              {video.video_age_days !== null ? `Idade: ${video.video_age_days} dia(s) · ` : ''}
              {video.channel_baseline_source === 'channel_uploads'
                ? 'Base: uploads recentes do próprio canal'
                : 'Base: dados públicos disponíveis'}
            </p>
            <p className="text-faint">
              Dados reais: YouTube Data API v3
              {video.data_origin === 'cache'
                ? ` · em cache${video.cached_at ? ` (coletados em ${formatDateTime(video.cached_at)})` : ''}`
                : ''}
              {video.ai_interpretation ? ' · relevância, motivo e pontos fortes: interpretação da IA' : ''}
            </p>
          </div>
        </details>

        <div className="mt-auto flex items-center gap-2 pt-4">
          <Button
            className="min-w-0 flex-1 text-[11px] font-semibold tracking-wide"
            size="sm"
            onClick={() => void onSend(video)}
            loading={sending}
            disabled={sending}
          >
            {!sending ? <Send className="h-3.5 w-3.5" aria-hidden /> : null}
            ENVIAR PARA O LABORATÓRIO DE IDEIAS
          </Button>
          <a
            href={video.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line-strong bg-overlay-2 text-ink-soft transition hover:border-brand-400/40 hover:text-ink"
            title="Abrir vídeo no YouTube"
            aria-label={`Abrir vídeo ${video.title} no YouTube`}
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </a>
        </div>
      </div>
    </Card>
  )
}

export function RadarResultView({ run }: { run: ResearchRun }) {
  const navigate = useNavigate()
  const toast = useToast()
  const result = parseRadarResult(run.result)
  const kindMeta = researchKindMeta[run.kind] ?? { label: run.kind, tone: 'neutral' as const }
  const statusMeta = researchStatusMeta[run.status] ?? {
    label: run.status,
    tone: 'neutral' as const,
  }
  const videos = useMemo(() => result?.videos ?? [], [result])
  const channels = useMemo(() => result?.channels ?? [], [result])
  const analysis = result?.analysis ?? null
  const webSources = result?.web_sources ?? []

  const [nicheFilter, setNicheFilter] = useState('all')
  const [subnicheFilter, setSubnicheFilter] = useState('all')
  const [referenceTypeFilter, setReferenceTypeFilter] = useState('all')
  const [stageFilter, setStageFilter] = useState('all')
  const [viewsFilter, setViewsFilter] = useState('all')
  const [periodFilter, setPeriodFilter] = useState('all')
  const [durationFilter, setDurationFilter] = useState('all')
  const [relevanceFilter, setRelevanceFilter] = useState('all')
  const [performanceFilter, setPerformanceFilter] = useState('all')
  const [visibleCount, setVisibleCount] = useState(15)
  const [channelsVisible, setChannelsVisible] = useState(10)
  const [sendingVideoId, setSendingVideoId] = useState<string | null>(null)
  const [sendingRecommendationId, setSendingRecommendationId] = useState<string | null>(null)

  const niches = useMemo(
    () => Array.from(new Set(videos.map((video) => video.niche).filter(Boolean))).sort(),
    [videos],
  )
  const subniches = useMemo(
    () =>
      Array.from(
        new Set(
          videos
            .filter((video) => nicheFilter === 'all' || video.niche === nicheFilter)
            .map((video) => video.subniche)
            .filter(Boolean),
        ),
      ).sort(),
    [videos, nicheFilter],
  )
  const filteredChannels = useMemo(() => {
    if (referenceTypeFilter === 'all') return channels
    return channels.filter((channel) => channel.classification === referenceTypeFilter)
  }, [channels, referenceTypeFilter])
  const visibleChannels = filteredChannels.slice(0, channelsVisible)

  const referenceTime = useMemo(() => {
    const candidates = [run.completed_at, run.created_at]
    for (const candidate of candidates) {
      if (!candidate) continue
      const time = new Date(candidate).getTime()
      if (Number.isFinite(time)) return time
    }
    return 0
  }, [run.completed_at, run.created_at])

  const filtered = useMemo(() => {
    return videos.filter((video) => {
      if (nicheFilter !== 'all' && video.niche !== nicheFilter) return false
      if (subnicheFilter !== 'all' && video.subniche !== subnicheFilter) return false
      if (referenceTypeFilter !== 'all' && video.reference_type !== referenceTypeFilter) return false
      if (stageFilter !== 'all' && video.channel_stage !== stageFilter) return false
      if (viewsFilter !== 'all') {
        if (video.view_count === null) return false
        if (viewsFilter === 'lt10k' && video.view_count >= 10000) return false
        if (viewsFilter === '10k-100k' && (video.view_count < 10000 || video.view_count >= 100000)) return false
        if (viewsFilter === '100k-1m' && (video.view_count < 100000 || video.view_count >= 1000000)) return false
        if (viewsFilter === 'gt1m' && video.view_count < 1000000) return false
      }
      if (periodFilter !== 'all') {
        if (!video.published_at) return false
        const published = new Date(video.published_at).getTime()
        if (!Number.isFinite(published)) return false
        if (referenceTime > 0 && referenceTime - published > Number(periodFilter) * 86400000) return false
      }
      if (durationFilter !== 'all') {
        if (video.duration_seconds === null) return false
        if (durationFilter === 'short' && video.video_format !== 'short') return false
        if (durationFilter === 'medium' && (video.duration_seconds <= 180 || video.duration_seconds > 1200)) return false
        if (durationFilter === 'long' && video.duration_seconds <= 1200) return false
      }
      if (relevanceFilter === 'alta' && video.relevance !== 'alta') return false
      if (relevanceFilter === 'media' && video.relevance !== 'media') return false
      if (relevanceFilter === 'baixa' && video.relevance !== 'baixa') return false
      if (relevanceFilter === 'media_ou_alta' && video.relevance === 'baixa') return false
      if (performanceFilter === 'outliers' && !video.outlier) return false
      if (performanceFilter === 'excepcional' && video.performance_level !== 'excepcional') return false
      if (performanceFilter === 'acima_do_habitual' && video.performance_level !== 'acima_do_habitual') return false
      if (performanceFilter === 'alta' && video.opportunity_indicator !== 'alta') return false
      if (performanceFilter === 'media_ou_alta' && video.opportunity_indicator === 'baixa') return false
      if (performanceFilter === 'crescendo' && video.growth_status !== 'crescendo') return false
      return true
    })
  }, [
    videos,
    nicheFilter,
    subnicheFilter,
    referenceTypeFilter,
    stageFilter,
    viewsFilter,
    periodFilter,
    durationFilter,
    relevanceFilter,
    performanceFilter,
    referenceTime,
  ])
  const visibleVideos = filtered.slice(0, visibleCount)
  const hasFilters =
    nicheFilter !== 'all' ||
    subnicheFilter !== 'all' ||
    referenceTypeFilter !== 'all' ||
    stageFilter !== 'all' ||
    viewsFilter !== 'all' ||
    periodFilter !== 'all' ||
    durationFilter !== 'all' ||
    relevanceFilter !== 'all' ||
    performanceFilter !== 'all'
  const resetVisible = () => {
    setVisibleCount(15)
    setChannelsVisible(10)
  }
  const clearFilters = () => {
    setNicheFilter('all')
    setSubnicheFilter('all')
    setReferenceTypeFilter('all')
    setStageFilter('all')
    setViewsFilter('all')
    setPeriodFilter('all')
    setDurationFilter('all')
    setRelevanceFilter('all')
    setPerformanceFilter('all')
    resetVisible()
  }

  const handleSend = async (video: RadarVideo) => {
    setSendingVideoId(video.video_id)
    try {
      const { idea } = await generateIdeaFromReference({
        research_run_id: run.id,
        video_id: video.video_id,
        channel_id: run.channel_id ?? null,
      })
      toast({
        tone: 'success',
        title: 'Ideia original gerada',
        description: idea.title,
      })
      navigate(`/criar?aba=ideias&idea=${encodeURIComponent(idea.id)}`)
    } catch (error) {
      toast({
        tone: 'error',
        title: 'Não foi possível gerar a ideia',
        description: getErrorMessage(error),
      })
    } finally {
      setSendingVideoId(null)
    }
  }

  const handleSendRecommendation = async (recommendation: RadarRecommendation) => {
    setSendingRecommendationId(recommendation.id)
    try {
      const { idea } = await generateIdeaFromRecommendation({
        research_run_id: run.id,
        recommendation_id: recommendation.id,
        channel_id: run.channel_id ?? null,
      })
      toast({
        tone: 'success',
        title: 'Ideia desenvolvida no Laboratório',
        description: idea.title,
      })
      navigate(`/criar?aba=ideias&idea=${encodeURIComponent(idea.id)}`)
    } catch (error) {
      toast({
        tone: 'error',
        title: 'Não foi possível enviar a recomendação ao Laboratório',
        description: getErrorMessage(error),
      })
    } finally {
      setSendingRecommendationId(null)
    }
  }

  return (
    <div className="animate-fade-up space-y-5">
      <Card className="p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={kindMeta.tone}>{kindMeta.label}</Badge>
          <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
          {result?.sources_summary.auto_profile ? (
            <Badge tone="brand">Perfil automático do canal</Badge>
          ) : null}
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
        {result?.sources_summary.profile_niche ? (
          <p className="mt-1.5 text-xs text-muted">
            Nicho identificado automaticamente:{' '}
            <span className="font-medium text-ink-soft">{result.sources_summary.profile_niche}</span>
          </p>
        ) : null}
        {run.error_message ? (
          <Alert tone="danger" title="A pesquisa falhou" className="mt-4">
            {run.error_message}
          </Alert>
        ) : null}

        {result?.no_results ? (
          <Alert tone="info" className="mt-4">
            Nenhum canal ou vídeo com relevância editorial suficiente foi encontrado para este perfil
            e filtros. Nada foi preenchido com resultados irrelevantes; ajuste o período/formato ou
            atualize o perfil do canal no Mapa de Mercado.
          </Alert>
        ) : null}
        {result?.profile_generated_at ? (
          <p className="mt-2 text-[11px] text-faint">
            Perfil editorial gerado em {formatDateTime(result.profile_generated_at)}
            {result.cache.used
              ? ` · cache reutilizado (${result.cache.cached_channels} canal(is), ${result.cache.cached_videos} vídeo(s)${result.cache.latest_captured_at ? ` · coleta mais recente em ${formatDateTime(result.cache.latest_captured_at)}` : ''})`
              : ''}
            {' '}· dados atuais coletados em {formatDateTime(run.completed_at ?? run.created_at)}
          </p>
        ) : null}

        {result?.warnings?.length ? (
          <div className="mt-4 space-y-2">
            {result.warnings.map((warning, index) => (
              <Alert key={`${warning}-${index}`} tone="warning">
                {warning}
              </Alert>
            ))}
          </div>
        ) : null}

        <div className="mt-4 flex flex-wrap gap-2">
          <Badge tone="neutral">{channels.length} canal(is) relevante(s)</Badge>
          <Badge tone="brand">{result?.sources_summary.direct_competitors ?? 0} concorrente(s) direto(s)</Badge>
          <Badge tone="neutral">{result?.sources_summary.format_references ?? 0} referência(s) de formato</Badge>
          <Badge tone="neutral">{videos.length} vídeo(s) relevante(s)</Badge>
          <Badge tone="success">{result?.outliers.length ?? 0} em destaque de desempenho</Badge>
          <Badge tone="brand">
            {videos.filter((video) => video.opportunity_indicator === 'alta').length} com oportunidade alta
          </Badge>
        </div>
        {((channels.length > 0 && channels.length < 10) ||
          (videos.length > 0 && videos.length < 15)) ? (
          <p className="mt-3 text-[11px] leading-relaxed text-faint">
            Foram aprovados {channels.length} canal(is) e {videos.length} vídeo(s) com evidência
            editorial suficiente. A lista não foi preenchida com resultados fracos para atingir uma
            quantidade mínima.
          </p>
        ) : null}

        <details className="mt-3 rounded-xl border border-line bg-abyss-900/40">
          <summary className="cursor-pointer list-none px-3.5 py-2.5 text-xs font-medium text-ink-soft">
            Ver resumo, justificativa, limitações e critérios
          </summary>
          <div className="space-y-2 border-t border-line/70 px-3.5 py-3 text-[11px] leading-relaxed text-faint">
            {run.summary ? <p className="text-[13px] leading-relaxed text-ink-soft">{run.summary}</p> : null}
            {result?.queries_used?.length ? (
              <p>
                Consultas usadas: {result.queries_used.map((query) => `"${query}"`).join(' · ')}
              </p>
            ) : null}
            {result?.recommendation_note ? <p>{result.recommendation_note}</p> : null}
            <p>{result?.criteria.description}</p>
          </div>
        </details>

        {result?.exclusions && Object.values(result.exclusions).some((value) => value > 0) ? (
          <details className="mt-3 rounded-xl border border-line bg-abyss-900/40">
            <summary className="cursor-pointer list-none px-3.5 py-2.5 text-xs font-medium text-ink-soft">
              Resultados filtrados automaticamente
            </summary>
            <p className="border-t border-line/70 px-3.5 py-3 text-[11px] leading-relaxed text-faint">
              Canais próprios: {result.exclusions.own_channels ?? 0} · canais irrelevantes: {result.exclusions.irrelevant_channels ?? 0} · vídeos próprios: {result.exclusions.own_channel_videos ?? 0} · Shorts/formato: {result.exclusions.format_excluded ?? 0} · período: {result.exclusions.period_excluded ?? 0} · duplicados: {result.exclusions.duplicate_videos ?? 0} · vídeos irrelevantes: {result.exclusions.irrelevant_videos ?? 0} · vídeos não avaliados: {result.exclusions.unassessed_videos ?? 0}.
            </p>
          </details>
        ) : null}
      </Card>

      <Card>
        <CardHeader>
          <div>
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-brand-300" aria-hidden />
              <CardTitle>Canais relevantes descobertos</CardTitle>
              <Badge tone="neutral">{filteredChannels.length}</Badge>
            </div>
            <p className="mt-1 text-xs text-muted">
              Triagem editorial feita antes dos vídeos: concorrentes diretos, referências de formato e
              canais adjacentes. Canais irrelevantes e o próprio canal são excluídos por ID real.
              Exibindo {visibleChannels.length} de {filteredChannels.length}; carregue mais sem repetir
              a pesquisa.
            </p>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {filteredChannels.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-[13px] leading-relaxed text-muted">
              {channels.length === 0
                ? 'Nenhum canal com relação editorial suficiente foi aprovado na triagem. O Radar não recomenda canais irrelevantes para preencher a tela.'
                : 'Nenhum canal corresponde ao tipo de referência selecionado.'}
            </p>
          ) : (
            <>
              {(['direct_competitor', 'format_reference', 'adjacent'] as const).map((classification) => {
                const group = visibleChannels.filter((channel) => channel.classification === classification)
                if (group.length === 0) return null
                const meta = referenceMeta[classification]
                return (
                  <section key={classification} className="space-y-2.5">
                    <div>
                      <h3 className="font-display text-sm font-semibold text-ink">{meta.label}s</h3>
                      <p className="mt-0.5 text-xs text-muted">
                        {classification === 'direct_competitor'
                          ? 'Canais com proposta editorial e público semelhantes ao canal analisado.'
                          : classification === 'format_reference'
                            ? 'Canais de temas diferentes que usam formatos narrativos/estruturas úteis para inspiração original.'
                            : 'Mercados vizinhos com possível valor de referência.'}
                      </p>
                    </div>
                    <div className="grid gap-3 xl:grid-cols-2">
                      {group.map((channel) => (
                        <ChannelCard key={channel.channel_id} channel={channel} />
                      ))}
                    </div>
                  </section>
                )
              })}
              {filteredChannels.length > 10 ? (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {filteredChannels.length > channelsVisible ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setChannelsVisible((count) => Math.min(filteredChannels.length, count + 10))}
                    >
                      Carregar mais {Math.min(10, filteredChannels.length - channelsVisible)} canal(is) já analisado(s)
                    </Button>
                  ) : null}
                  {channelsVisible > 10 ? (
                    <Button variant="ghost" size="sm" onClick={() => setChannelsVisible(10)}>
                      Mostrar menos canais
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-brand-300" aria-hidden />
              <CardTitle>Vídeos relevantes</CardTitle>
              <Badge tone="neutral">{filtered.length}</Badge>
            </div>
            <p className="mt-1 text-xs text-muted">
              Cards com thumbnail, métricas reais, relevância editorial separada do desempenho e
              motivo da seleção. Exibindo {visibleVideos.length} de {filtered.length}; carregue mais sem
              repetir a pesquisa.
            </p>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 rounded-xl border border-line bg-abyss-900/30 p-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            <Field label="Nicho" htmlFor="radar-filter-niche">
              <Select
                id="radar-filter-niche"
                value={nicheFilter}
                onChange={(event) => {
                  setNicheFilter(event.target.value)
                  setSubnicheFilter('all')
                  resetVisible()
                }}
              >
                <option value="all">Todos os nichos</option>
                {niches.map((niche) => (
                  <option key={niche} value={niche}>
                    {niche}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Subnicho" htmlFor="radar-filter-subniche">
              <Select
                id="radar-filter-subniche"
                value={subnicheFilter}
                onChange={(event) => {
                  setSubnicheFilter(event.target.value)
                  resetVisible()
                }}
              >
                <option value="all">Todos os subnichos</option>
                {subniches.map((subniche) => (
                  <option key={subniche} value={subniche}>
                    {subniche}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Tipo de referência" htmlFor="radar-filter-reference">
              <Select
                id="radar-filter-reference"
                value={referenceTypeFilter}
                onChange={(event) => {
                  setReferenceTypeFilter(event.target.value)
                  resetVisible()
                }}
              >
                <option value="all">Todos os tipos</option>
                <option value="direct_competitor">Concorrente direto</option>
                <option value="format_reference">Referência de formato</option>
                <option value="adjacent">Canal adjacente</option>
              </Select>
            </Field>
            <Field label="Tamanho do canal" htmlFor="radar-filter-stage">
              <Select
                id="radar-filter-stage"
                value={stageFilter}
                onChange={(event) => {
                  setStageFilter(event.target.value)
                  resetVisible()
                }}
              >
                <option value="all">Todos os tamanhos</option>
                <option value="novo">Canal novo</option>
                <option value="pequeno">Canal pequeno</option>
                <option value="medio">Canal médio</option>
                <option value="estabelecido">Canal estabelecido</option>
              </Select>
            </Field>
            <Field label="Visualizações" htmlFor="radar-filter-views">
              <Select
                id="radar-filter-views"
                value={viewsFilter}
                onChange={(event) => {
                  setViewsFilter(event.target.value)
                  resetVisible()
                }}
              >
                <option value="all">Qualquer faixa</option>
                <option value="lt10k">Até 10 mil</option>
                <option value="10k-100k">10 mil a 100 mil</option>
                <option value="100k-1m">100 mil a 1 milhão</option>
                <option value="gt1m">Mais de 1 milhão</option>
              </Select>
            </Field>
            <Field label="Período de publicação" htmlFor="radar-filter-period">
              <Select
                id="radar-filter-period"
                value={periodFilter}
                onChange={(event) => {
                  setPeriodFilter(event.target.value)
                  resetVisible()
                }}
              >
                <option value="all">Qualquer período</option>
                <option value="7">Últimos 7 dias</option>
                <option value="30">Últimos 30 dias</option>
                <option value="90">Últimos 90 dias</option>
                <option value="365">Últimos 12 meses</option>
              </Select>
            </Field>
            <Field label="Duração" htmlFor="radar-filter-duration">
              <Select
                id="radar-filter-duration"
                value={durationFilter}
                onChange={(event) => {
                  setDurationFilter(event.target.value)
                  resetVisible()
                }}
              >
                <option value="all">Qualquer duração</option>
                <option value="short">Breve/Short (até 3 min)</option>
                <option value="medium">Médio (3 a 20 min)</option>
                <option value="long">Longo (mais de 20 min)</option>
              </Select>
            </Field>
            <Field label="Relevância" htmlFor="radar-filter-relevance">
              <Select
                id="radar-filter-relevance"
                value={relevanceFilter}
                onChange={(event) => {
                  setRelevanceFilter(event.target.value)
                  resetVisible()
                }}
              >
                <option value="all">Todas as relevâncias</option>
                <option value="alta">Relevância alta</option>
                <option value="media_ou_alta">Média ou alta</option>
                <option value="media">Média</option>
                <option value="baixa">Baixa</option>
              </Select>
            </Field>
            <Field label="Desempenho" htmlFor="radar-filter-performance">
              <Select
                id="radar-filter-performance"
                value={performanceFilter}
                onChange={(event) => {
                  setPerformanceFilter(event.target.value)
                  resetVisible()
                }}
              >
                <option value="all">Todos os desempenhos</option>
                <option value="excepcional">Excepcional em relação ao canal</option>
                <option value="acima_do_habitual">Acima do habitual</option>
                <option value="outliers">Fora da curva</option>
                <option value="alta">Oportunidade alta</option>
                <option value="media_ou_alta">Oportunidade média ou alta</option>
                <option value="crescendo">Canal em crescimento</option>
              </Select>
            </Field>
          </div>
          {hasFilters ? (
            <div className="flex justify-end">
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                Limpar filtros
              </Button>
            </div>
          ) : null}

          {filtered.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-[13px] leading-relaxed text-muted">
              {videos.length === 0
                ? 'Nenhum vídeo relevante foi aprovado editorialmente para este perfil e filtros. Nenhum resultado irrelevante foi exibido para preencher a tela.'
                : 'Nenhum vídeo corresponde aos filtros selecionados.'}
            </p>
          ) : (
            <>
              <section className="grid gap-4 xl:grid-cols-2">
                {visibleVideos.map((video) => (
                  <RadarVideoCard
                    key={video.video_id}
                    video={video}
                    sending={sendingVideoId === video.video_id}
                    onSend={(item) => void handleSend(item)}
                  />
                ))}
              </section>
              {filtered.length > 15 ? (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {filtered.length > visibleCount ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setVisibleCount((count) => Math.min(filtered.length, count + 15))}
                    >
                      Carregar mais {Math.min(15, filtered.length - visibleCount)} vídeo(s) já analisado(s)
                    </Button>
                  ) : null}
                  {visibleCount > 15 ? (
                    <Button variant="ghost" size="sm" onClick={() => setVisibleCount(15)}>
                      Mostrar menos
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>

      <Card className="border-brand-400/25">
        <CardHeader>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-4 w-4 text-brand-300" aria-hidden />
              <CardTitle>OPORTUNIDADES RECOMENDADAS PELA IA</CardTitle>
              {result?.recommendations.length ? (
                <Badge tone="brand">{result.recommendations.length} ideia(s)</Badge>
              ) : null}
              {result?.recommendation_generated_at ? (
                <span className="text-[11px] text-faint">
                  geradas em {formatDateTime(result.recommendation_generated_at)}
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-xs text-muted">
              O motor cruza o perfil editorial do canal, os canais aprovados, os vídeos reais desta
              pesquisa e o histórico de ideias para sugerir o que vale a pena produzir agora. As
              recomendações complementam os canais e vídeos originais desta pesquisa.
            </p>
          </div>
        </CardHeader>
        <CardContent>
          {!result || result.recommendation_status === 'not_generated' ? (
            <Alert tone="info">
              Esta pesquisa foi salva antes do motor de recomendações. Execute uma nova pesquisa no
              Radar para gerar oportunidades recomendadas pela IA.
            </Alert>
          ) : result.recommendation_status === 'failed' ? (
            <Alert tone="warning">
              {result.recommendation_note ??
                'Não foi possível gerar recomendações nesta execução. Os resultados da pesquisa foram preservados; tente novamente mais tarde.'}
            </Alert>
          ) : result.recommendation_status === 'insufficient_data' ||
            result.recommendations.length === 0 ? (
            <Alert tone="info">
              {result.recommendation_note ??
                'Não há evidências reais suficientes nesta pesquisa para recomendar ideias com segurança. Nenhuma recomendação genérica foi criada.'}
            </Alert>
          ) : (
            <div className="space-y-4">
              {result.recommendation_note ? (
                <Alert tone="info">{result.recommendation_note}</Alert>
              ) : null}
              {result.recommendations.map((recommendation) => (
                <RecommendationCard
                  key={recommendation.id}
                  recommendation={recommendation}
                  sending={sendingRecommendationId === recommendation.id}
                  onSend={(item) => void handleSendRecommendation(item)}
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {analysis ? (
        <details className="rounded-2xl border border-line bg-panel/70">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-4 text-sm font-semibold text-ink-soft">
            <Radar className="h-4 w-4 text-brand-300" aria-hidden />
            Análise de mercado complementar (temas, palavras-chave e oportunidades)
            <Badge tone="neutral" className="ml-auto">
              {analysis.themes.length + analysis.keywords.length + analysis.opportunities.length}
            </Badge>
          </summary>
          <div className="space-y-4 border-t border-line/70 p-5">
            {analysis.themes.length > 0 ? (
              <div>
                <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-ink">
                  <Radar className="h-4 w-4 text-brand-300" aria-hidden /> Temas e subnichos identificados
                </h3>
                <div className="mt-2 grid gap-3 md:grid-cols-2">
                  {analysis.themes.map((theme, index) => (
                    <div key={`${theme.name}-${index}`} className="rounded-xl border border-line bg-abyss-900/40 p-3.5">
                      <p className="text-sm font-medium text-ink">{theme.name}</p>
                      {theme.why ? <p className="mt-1 text-xs leading-relaxed text-muted">{theme.why}</p> : null}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
            {analysis.keywords.length > 0 ? (
              <div>
                <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-ink">
                  <Tags className="h-4 w-4 text-brand-300" aria-hidden /> Palavras-chave e variações
                </h3>
                <div className="mt-2 grid gap-2 md:grid-cols-3">
                  {analysis.keywords.map((keyword, index) => (
                    <div key={`${keyword.term}-${index}`} className="rounded-xl border border-line bg-abyss-900/40 p-3">
                      <p className="font-mono text-xs font-medium text-brand-200">{keyword.term}</p>
                      {keyword.opportunity ? (
                        <p className="mt-1 text-[11px] leading-relaxed text-muted">{keyword.opportunity}</p>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
            {analysis.opportunities.length > 0 ? (
              <div>
                <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-ink">
                  <Lightbulb className="h-4 w-4 text-brand-300" aria-hidden /> Oportunidades identificadas
                </h3>
                <div className="mt-2 space-y-2">
                  {analysis.opportunities.map((opportunity, index) => (
                    <div key={`${opportunity.title}-${index}`} className="rounded-xl border border-line bg-abyss-900/40 p-3.5">
                      <p className="text-sm font-semibold text-ink">{opportunity.title}</p>
                      {opportunity.why ? <p className="mt-1 text-xs leading-relaxed text-muted">{opportunity.why}</p> : null}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
            {(analysis.risks.length > 0 || analysis.next_data_to_collect.length > 0) ? (
              <div className="grid gap-3 md:grid-cols-2">
                {analysis.risks.length > 0 ? (
                  <div className="rounded-xl border border-line bg-abyss-900/40 p-3.5">
                    <p className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                      <AlertTriangle className="h-3.5 w-3.5 text-warning" aria-hidden /> Riscos e limitações
                    </p>
                    <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-muted">
                      {analysis.risks.map((risk, index) => (
                        <li key={`${risk}-${index}`}>• {risk}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {analysis.next_data_to_collect.length > 0 ? (
                  <div className="rounded-xl border border-line bg-abyss-900/40 p-3.5">
                    <p className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                      <BarChart3 className="h-3.5 w-3.5 text-brand-300" aria-hidden /> Próximos dados a coletar
                    </p>
                    <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-muted">
                      {analysis.next_data_to_collect.map((item, index) => (
                        <li key={`${item}-${index}`}>• {item}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </details>
      ) : null}

      <details className="rounded-2xl border border-line bg-panel/70">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-4 text-sm font-semibold text-ink-soft">
          <Sparkles className="h-4 w-4 text-brand-300" aria-hidden />
          Fontes, links e dados coletados
          <Badge tone="neutral" className="ml-auto">
            {webSources.length} fonte(s) web
          </Badge>
        </summary>
        <div className="space-y-4 border-t border-line/70 p-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-line bg-abyss-900/40 p-3.5">
              <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">YouTube Data API v3</p>
              <p className="mt-1 text-sm text-ink-soft">
                {result?.sources_summary.youtube_videos ?? videos.length} vídeo(s) real(is)
              </p>
            </div>
            <div className="rounded-xl border border-line bg-abyss-900/40 p-3.5">
              <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">Firecrawl</p>
              <p className="mt-1 text-sm text-ink-soft">
                {result?.sources_summary.firecrawl_sources ?? webSources.length} fonte(s) web
              </p>
            </div>
            <div className="rounded-xl border border-line bg-abyss-900/40 p-3.5">
              <p className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">DeepSeek</p>
              <p className="mt-1 text-sm text-ink-soft">
                {result?.sources_summary.deepseek_used
                  ? `Interpretação (${result.sources_summary.deepseek_model ?? run.model ?? 'modelo configurado'})`
                  : 'Não utilizada nesta pesquisa'}
              </p>
            </div>
          </div>
          {webSources.length > 0 ? (
            <ul className="space-y-2">
              {webSources.map((source) => (
                <li key={source.url} className="rounded-xl border border-line bg-abyss-900/40 p-3">
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-start gap-1 text-xs font-medium text-brand-300 transition hover:text-brand-200"
                  >
                    <span>{source.title ?? source.url}</span>
                    <ArrowUpRight className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
                  </a>
                  {source.description ? (
                    <p className="mt-1 text-[11px] leading-relaxed text-muted">{source.description}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-faint">Nenhuma fonte web complementar retornada pelo Firecrawl.</p>
          )}
          {videos.length > 0 ? (
            <details className="rounded-xl border border-line bg-abyss-900/40">
              <summary className="cursor-pointer list-none px-3.5 py-2.5 text-xs font-medium text-ink-soft">
                Links dos vídeos coletados ({videos.length})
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
        </div>
      </details>
    </div>
  )
}
