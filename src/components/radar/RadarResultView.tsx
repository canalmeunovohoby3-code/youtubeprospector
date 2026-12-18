import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowUpRight, ExternalLink, Flame, Send } from 'lucide-react'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Field, Input, Select } from '@/components/ui/Field'
import { useToast } from '@/components/ui/useToast'
import { formatDate, formatDateTime, getErrorMessage } from '@/lib/utils'
import { generateIdeaFromReference } from '@/services/integrations/ideaLab'
import type { ResearchRun } from '@/types/domain'
import {
  parseRadarResult,
  type RadarOutlierStatus,
  type RadarPerformanceLevel,
  type RadarVideo,
} from '@/types/radar'

const numberFormat = new Intl.NumberFormat('pt-BR')
const compactNumber = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 })

function formatNumber(value: number | null): string {
  return value === null ? '—' : numberFormat.format(value)
}

function formatCompact(value: number | null): string {
  return value === null ? '—' : compactNumber.format(value)
}

function formatRatio(value: number | null): string {
  if (value === null) return '—'
  return `${value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}×`
}

const outlierStatusMeta: Record<
  RadarOutlierStatus,
  { label: string; tone: 'success' | 'warning' | 'neutral' }
> = {
  outlier_confirmado: { label: 'Outlier confirmado', tone: 'success' },
  oportunidade_promissoria: { label: 'Oportunidade promissória', tone: 'warning' },
  dados_insuficientes: { label: 'Dados insuficientes', tone: 'neutral' },
}

const bandLabel: Record<string, string> = {
  mega_outlier: 'Mega outlier',
  viral: 'Viral',
  forte_outlier: 'Forte outlier',
  notavel: 'Notável',
  acima_da_media: 'Acima da média',
  normal: 'Normal',
  sem_baseline: 'Sem baseline',
}

const performanceMeta: Record<
  RadarPerformanceLevel,
  { label: string; tone: 'success' | 'brand' | 'neutral' | 'warning' }
> = {
  excepcional: { label: 'Desempenho excepcional', tone: 'success' },
  acima_do_habitual: { label: 'Acima do habitual', tone: 'brand' },
  dentro_do_padrao: { label: 'Dentro do padrão', tone: 'neutral' },
  abaixo_do_habitual: { label: 'Abaixo do habitual', tone: 'warning' },
  dados_insuficientes: { label: 'Dados insuficientes', tone: 'neutral' },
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
  const status = outlierStatusMeta[video.outlier_status]
  const performance = performanceMeta[video.performance_level]
  const confidenceTone =
    video.baseline_confidence === 'alta'
      ? 'success'
      : video.baseline_confidence === 'media'
        ? 'brand'
        : 'neutral'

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
            <Flame className="h-9 w-9" aria-hidden />
          </div>
        )}
        <div className="absolute top-2 left-2 flex flex-wrap gap-1.5">
          <Badge tone={status.tone}>{status.label}</Badge>
          {video.outlier_band && video.outlier_band !== 'sem_baseline' ? (
            <Badge tone="neutral">{bandLabel[video.outlier_band] ?? video.outlier_band}</Badge>
          ) : null}
        </div>
        {video.opportunity_score !== null ? (
          <span className="absolute top-2 right-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white tabular-nums">
            score {video.opportunity_score}
          </span>
        ) : null}
      </a>

      <div className="flex flex-1 flex-col p-4">
        <a
          href={video.url}
          target="_blank"
          rel="noopener noreferrer"
          className="line-clamp-2 inline-flex items-start gap-1 font-display text-sm leading-snug font-semibold text-ink transition hover:text-brand-200"
        >
          <span>{video.title}</span>
          <ArrowUpRight className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        </a>
        <p className="mt-1 text-xs text-muted">
          {video.channel_title}
          {video.published_at ? ` · ${formatDate(video.published_at)}` : ''}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <Badge tone={performance.tone}>{performance.label}</Badge>
          <Badge tone={confidenceTone}>Baseline {video.baseline_confidence}</Badge>
          {video.snapshots_count > 0 ? (
            <Badge tone="neutral">{video.snapshots_count} snapshot(s)</Badge>
          ) : null}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-line bg-abyss-900/40 p-3 text-xs sm:grid-cols-4">
          <div>
            <p className="text-[10px] tracking-wide text-faint uppercase">Views</p>
            <p className="mt-0.5 font-medium text-ink-soft tabular-nums">{formatCompact(video.view_count)}</p>
          </div>
          <div>
            <p className="text-[10px] tracking-wide text-faint uppercase">Inscritos</p>
            <p className="mt-0.5 font-medium text-ink-soft tabular-nums">
              {video.hidden_subscriber_count ? 'oculto' : formatCompact(video.subscriber_count)}
            </p>
          </div>
          <div>
            <p className="text-[10px] tracking-wide text-faint uppercase">VSR</p>
            <p className="mt-0.5 font-medium text-ink-soft tabular-nums">{formatRatio(video.views_per_subscriber)}</p>
          </div>
          <div>
            <p className="text-[10px] tracking-wide text-faint uppercase">× mediana do canal</p>
            <p className="mt-0.5 font-medium text-ink-soft tabular-nums">
              {formatRatio(video.outlier_multiplier)}
              {video.baseline_sample_size > 0 ? (
                <span className="ml-1 font-normal text-faint">({video.baseline_sample_size})</span>
              ) : null}
            </p>
          </div>
        </div>

        {video.vph_24h !== null || video.acceleration !== null ? (
          <p className="mt-2 text-[11px] text-faint">
            {video.vph_24h !== null ? `VPH 24h: ${formatCompact(video.vph_24h)}` : ''}
            {video.vph_24h !== null && video.acceleration !== null ? ' · ' : ''}
            {video.acceleration !== null ? `Aceleração: ${formatRatio(video.acceleration)}` : ''}
          </p>
        ) : null}

        <details className="mt-2.5 rounded-xl border border-line bg-abyss-900/30">
          <summary className="cursor-pointer list-none px-3 py-2 text-[11px] font-medium text-ink-soft">
            Ver métricas técnicas e detalhes
          </summary>
          <div className="space-y-2 border-t border-line/70 px-3 py-2.5 text-[11px] leading-relaxed text-muted">
            <p>
              <span className="font-medium text-ink-soft">Views exatas:</span>{' '}
              {formatNumber(video.view_count)} · <span className="font-medium text-ink-soft">Inscritos:</span>{' '}
              {video.hidden_subscriber_count ? 'oculto' : formatNumber(video.subscriber_count)}
            </p>
            <p>
              <span className="font-medium text-ink-soft">Mediana do baseline:</span>{' '}
              {formatNumber(video.baseline_median_views)} views ({video.baseline_sample_size} vídeos anteriores, confiança {video.baseline_confidence})
            </p>
            {video.outlier_reasons.length > 0 ? (
              <ul className="space-y-1">
                {video.outlier_reasons.slice(0, 3).map((reason, index) => (
                  <li key={`${reason}-${index}`}>• {reason}</li>
                ))}
              </ul>
            ) : null}
            {video.relevance_reason ? (
              <p>
                <span className="font-medium text-ink-soft">Relevância editorial:</span> {video.relevance_reason}
              </p>
            ) : null}
            {video.maturity_index !== null || video.projected_30d_views !== null ? (
              <p>
                <span className="font-medium text-ink-soft">Estimativas (não são dados reais):</span>{' '}
                {video.maturity_index !== null ? `maturidade ${(video.maturity_index * 100).toFixed(0)}%` : ''}
                {video.maturity_index !== null && video.projected_30d_views !== null ? ' · ' : ''}
                {video.projected_30d_views !== null ? `projeção 30d ${formatCompact(video.projected_30d_views)} views` : ''}
                {video.outlier_age_adjusted !== null ? ` · outlier ajustado por idade ${formatRatio(video.outlier_age_adjusted)}` : ''}
              </p>
            ) : null}
            <p>
              {video.views_per_day !== null ? `Views/dia: ${formatNumber(Math.round(video.views_per_day))} · ` : ''}
              {video.duration_seconds !== null ? `Duração: ${Math.round(video.duration_seconds / 60)} min · ` : ''}
              {video.data_origin === 'cache'
                ? `dados em cache${video.cached_at ? ` (coletados em ${formatDateTime(video.cached_at)})` : ''}`
                : 'dados coletados agora'}
              {video.last_snapshot_at ? ` · último snapshot em ${formatDateTime(video.last_snapshot_at)}` : ''}
            </p>
          </div>
        </details>

        <div className="mt-auto flex items-center gap-2 pt-3">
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

  const videos = useMemo(
    () =>
      (result?.videos ?? []).filter(
        (video) =>
          video.outlier_status === 'outlier_confirmado' ||
          video.outlier_status === 'oportunidade_promissoria',
      ),
    [result],
  )

  const [minViews, setMinViews] = useState(() =>
    result?.filters_applied.min_views != null ? String(result.filters_applied.min_views) : '5000',
  )
  const [maxViews, setMaxViews] = useState(() =>
    result?.filters_applied.max_views != null ? String(result.filters_applied.max_views) : '',
  )
  const [periodFilter, setPeriodFilter] = useState('all')
  const [formatFilter, setFormatFilter] = useState('all')
  const [stageFilter, setStageFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [minVsr, setMinVsr] = useState('')
  const [minMultiplier, setMinMultiplier] = useState('')
  const [minSubscribers, setMinSubscribers] = useState('')
  const [maxSubscribers, setMaxSubscribers] = useState('')
  const [onlyConfidentBaseline, setOnlyConfidentBaseline] = useState(false)
  const [visibleCount, setVisibleCount] = useState(15)
  const [sendingVideoId, setSendingVideoId] = useState<string | null>(null)

  const referenceTime = useMemo(() => {
    for (const candidate of [run.completed_at, run.created_at]) {
      if (!candidate) continue
      const time = new Date(candidate).getTime()
      if (Number.isFinite(time)) return time
    }
    return 0
  }, [run.completed_at, run.created_at])

  const filtered = useMemo(() => {
    const parsedMin = minViews.trim() === '' ? 0 : Number(minViews)
    const parsedMax = maxViews.trim() === '' ? null : Number(maxViews)
    const effectiveMin = Math.max(5000, Number.isFinite(parsedMin) ? parsedMin : 0)
    const effectiveMax = parsedMax !== null && Number.isFinite(parsedMax) ? parsedMax : null
    const parsedMinVsr = minVsr.trim() === '' ? null : Number(minVsr)
    const parsedMinMultiplier = minMultiplier.trim() === '' ? null : Number(minMultiplier)
    const parsedMinSubs = minSubscribers.trim() === '' ? null : Number(minSubscribers)
    const parsedMaxSubs = maxSubscribers.trim() === '' ? null : Number(maxSubscribers)
    return videos.filter((video) => {
      if (video.view_count === null) return false
      if (video.view_count < effectiveMin) return false
      if (effectiveMax !== null && video.view_count > effectiveMax) return false
      if (periodFilter !== 'all') {
        if (!video.published_at) return false
        const published = new Date(video.published_at).getTime()
        if (!Number.isFinite(published)) return false
        if (referenceTime > 0 && referenceTime - published > Number(periodFilter) * 86400000) return false
      }
      if (formatFilter === 'long' && video.video_format === 'short') return false
      if (formatFilter === 'short' && video.video_format !== 'short') return false
      if (stageFilter !== 'all' && video.channel_stage !== stageFilter) return false
      if (statusFilter === 'outlier_confirmado' && video.outlier_status !== 'outlier_confirmado') return false
      if (statusFilter === 'oportunidade_promissoria' && video.outlier_status !== 'oportunidade_promissoria') return false
      if (statusFilter === 'excepcional' && video.performance_level !== 'excepcional') return false
      if (statusFilter === 'acima_do_habitual' && video.performance_level !== 'acima_do_habitual') return false
      if (parsedMinVsr !== null && Number.isFinite(parsedMinVsr) && (video.views_per_subscriber === null || video.views_per_subscriber < parsedMinVsr)) return false
      if (parsedMinMultiplier !== null && Number.isFinite(parsedMinMultiplier) && (video.outlier_multiplier === null || video.outlier_multiplier < parsedMinMultiplier)) return false
      if (onlyConfidentBaseline && video.baseline_confidence === 'insuficiente') return false
      if (parsedMinSubs !== null && Number.isFinite(parsedMinSubs) && (video.subscriber_count === null || video.subscriber_count < parsedMinSubs)) return false
      if (parsedMaxSubs !== null && Number.isFinite(parsedMaxSubs) && (video.subscriber_count === null || video.subscriber_count > parsedMaxSubs)) return false
      return true
    })
  }, [videos, minViews, maxViews, periodFilter, formatFilter, stageFilter, statusFilter, minVsr, minMultiplier, minSubscribers, maxSubscribers, onlyConfidentBaseline, referenceTime])

  const visibleVideos = filtered.slice(0, visibleCount)
  const hasFilters =
    (Number(minViews) || 0) > 5000 ||
    maxViews.trim() !== '' ||
    periodFilter !== 'all' ||
    formatFilter !== 'all' ||
    stageFilter !== 'all' ||
    statusFilter !== 'all' ||
    minVsr.trim() !== '' ||
    minMultiplier.trim() !== '' ||
    minSubscribers.trim() !== '' ||
    maxSubscribers.trim() !== '' ||
    onlyConfidentBaseline

  const resetVisible = () => setVisibleCount(15)
  const clearFilters = () => {
    setMinViews('5000')
    setMaxViews('')
    setPeriodFilter('all')
    setFormatFilter('all')
    setStageFilter('all')
    setStatusFilter('all')
    setMinVsr('')
    setMinMultiplier('')
    setMinSubscribers('')
    setMaxSubscribers('')
    setOnlyConfidentBaseline(false)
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
      toast({ tone: 'success', title: 'Ideia original gerada', description: idea.title })
      navigate(`/criar?aba=ideias&idea=${encodeURIComponent(idea.id)}`)
    } catch (error) {
      toast({ tone: 'error', title: 'Não foi possível gerar a ideia', description: getErrorMessage(error) })
    } finally {
      setSendingVideoId(null)
    }
  }

  return (
    <div className="animate-fade-up space-y-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-base font-semibold tracking-[-0.01em] text-ink">
            {run.query}
          </h2>
          <Badge tone="success">{videos.length} vídeo(s) fora da curva</Badge>
          <span className="text-[11px] text-faint">
            dados coletados em {formatDateTime(run.completed_at ?? run.created_at)}
            {result?.profile_generated_at
              ? ` · perfil ${formatDateTime(result.profile_generated_at)}`
              : ''}
            {result?.cache.used ? ' · cache reutilizado' : ''}
          </span>
        </div>
        {run.error_message ? (
          <Alert tone="danger" title="A pesquisa falhou" className="mt-3">
            {run.error_message}
          </Alert>
        ) : null}
      </Card>

      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <Field label="Views mínimas" htmlFor="radar-filter-min-views">
            <Input
              id="radar-filter-min-views"
              type="number"
              min={5000}
              step={1000}
              value={minViews}
              onChange={(event) => {
                setMinViews(event.target.value)
                resetVisible()
              }}
            />
          </Field>
          <Field label="Views máximas" htmlFor="radar-filter-max-views">
            <Input
              id="radar-filter-max-views"
              type="number"
              min={0}
              step={1000}
              value={maxViews}
              placeholder="Sem limite"
              onChange={(event) => {
                setMaxViews(event.target.value)
                resetVisible()
              }}
            />
          </Field>
          <Field label="Período" htmlFor="radar-filter-period">
            <Select
              id="radar-filter-period"
              value={periodFilter}
              onChange={(event) => {
                setPeriodFilter(event.target.value)
                resetVisible()
              }}
            >
              <option value="all">Qualquer período</option>
              <option value="30">Últimos 30 dias</option>
              <option value="90">Últimos 90 dias</option>
              <option value="365">Últimos 12 meses</option>
            </Select>
          </Field>
          <Field label="Formato" htmlFor="radar-filter-format">
            <Select
              id="radar-filter-format"
              value={formatFilter}
              onChange={(event) => {
                setFormatFilter(event.target.value)
                resetVisible()
              }}
            >
              <option value="all">Todos os formatos</option>
              <option value="long">Vídeos longos</option>
              <option value="short">Shorts</option>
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
          <Field label="Classificação" htmlFor="radar-filter-status">
            <Select
              id="radar-filter-status"
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value)
                resetVisible()
              }}
            >
              <option value="all">Todas as oportunidades</option>
              <option value="outlier_confirmado">Outlier confirmado</option>
              <option value="oportunidade_promissoria">Oportunidade promissória</option>
              <option value="excepcional">Desempenho excepcional</option>
              <option value="acima_do_habitual">Acima do habitual</option>
            </Select>
          </Field>
        </div>

        <details className="mt-3 rounded-xl border border-line bg-abyss-900/30">
          <summary className="cursor-pointer list-none px-3 py-2 text-[11px] font-medium text-ink-soft">
            Filtros avançados (VSR, multiplicador, inscritos e baseline)
          </summary>
          <div className="grid gap-3 border-t border-line/70 p-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="VSR mínimo" htmlFor="radar-filter-vsr">
              <Input
                id="radar-filter-vsr"
                type="number"
                min={0}
                step={0.5}
                value={minVsr}
                placeholder="Ex.: 3"
                onChange={(event) => {
                  setMinVsr(event.target.value)
                  resetVisible()
                }}
              />
            </Field>
            <Field label="Multiplicador mínimo" htmlFor="radar-filter-multiplier">
              <Input
                id="radar-filter-multiplier"
                type="number"
                min={0}
                step={0.5}
                value={minMultiplier}
                placeholder="Ex.: 2"
                onChange={(event) => {
                  setMinMultiplier(event.target.value)
                  resetVisible()
                }}
              />
            </Field>
            <Field label="Inscritos mínimos" htmlFor="radar-filter-min-subs">
              <Input
                id="radar-filter-min-subs"
                type="number"
                min={0}
                step={1000}
                value={minSubscribers}
                placeholder="Sem mínimo"
                onChange={(event) => {
                  setMinSubscribers(event.target.value)
                  resetVisible()
                }}
              />
            </Field>
            <Field label="Inscritos máximos" htmlFor="radar-filter-max-subs">
              <Input
                id="radar-filter-max-subs"
                type="number"
                min={0}
                step={1000}
                value={maxSubscribers}
                placeholder="Sem máximo"
                onChange={(event) => {
                  setMaxSubscribers(event.target.value)
                  resetVisible()
                }}
              />
            </Field>
            <label className="flex items-center gap-2 text-xs text-ink-soft sm:col-span-2">
              <input
                type="checkbox"
                checked={onlyConfidentBaseline}
                onChange={(event) => {
                  setOnlyConfidentBaseline(event.target.checked)
                  resetVisible()
                }}
              />
              Mostrar somente oportunidades com baseline confiável (≥ 3 vídeos anteriores)
            </label>
          </div>
        </details>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-faint">
            Exibindo {visibleVideos.length} de {filtered.length} vídeo(s) fora da curva (mínimo real de 5.000 visualizações).
          </p>
          {hasFilters ? (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Limpar filtros
            </Button>
          ) : null}
        </div>
      </Card>

      {filtered.length === 0 ? (
        <Card className="p-6">
          <p className="text-center text-[13px] leading-relaxed text-muted">
            {videos.length === 0
              ? 'Nenhum vídeo comprovadamente fora da curva foi encontrado para este canal, perfil e filtros. Não foram encontradas oportunidades suficientes.'
              : 'Nenhum vídeo fora da curva corresponde aos filtros selecionados.'}
          </p>
        </Card>
      ) : (
        <>
          <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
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
            <div className="flex flex-wrap items-center justify-center gap-2">
              {filtered.length > visibleCount ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setVisibleCount((count) => Math.min(filtered.length, count + 15))}
                >
                  Carregar mais {Math.min(15, filtered.length - visibleCount)} vídeo(s)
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

      {result?.funnel ? (
        <details className="rounded-2xl border border-line bg-panel/70">
          <summary className="cursor-pointer list-none px-5 py-4 text-sm font-semibold text-ink-soft">
            Diagnóstico do funil de pesquisa
          </summary>
          <div className="space-y-2 border-t border-line/70 p-4">
            {result.funnel.steps.map((step) => (
              <div key={step.step} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line/70 bg-abyss-900/40 px-3 py-2 text-xs">
                <span className="text-ink-soft">{step.label}</span>
                <span className="text-faint">
                  restantes: <span className="text-ink-soft tabular-nums">{step.remaining}</span>
                  {step.excluded > 0 ? ` · excluídos nesta etapa: ${step.excluded}` : ''}
                </span>
              </div>
            ))}
          </div>
        </details>
      ) : null}

      {result?.trends && result.trends.trends.length > 0 ? (
        <details className="rounded-2xl border border-line bg-panel/70">
          <summary className="cursor-pointer list-none px-5 py-4 text-sm font-semibold text-ink-soft">
            Tendências com base nos vídeos encontrados ({result.trends.trends.length})
          </summary>
          <div className="space-y-2 border-t border-line/70 p-4">
            {result.trends.trends.slice(0, 10).map((trend) => (
              <div key={`${trend.phrase}-${trend.ngram_size}`} className="rounded-lg border border-line/70 bg-abyss-900/40 px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-ink-soft">{trend.phrase}</span>
                  <Badge tone={trend.status === 'emergente' || trend.status === 'validada' ? 'success' : 'neutral'}>
                    {trend.status.replaceAll('_', ' ')}
                  </Badge>
                  <span className="text-faint">
                    {trend.occurrences} vídeo(s) · {trend.channel_diversity} canal(is)
                    {trend.outlier_lift !== null ? ` · lift ${trend.outlier_lift}×` : ''}
                    {trend.temporal_growth !== null ? ` · crescimento temporal ${trend.temporal_growth}×` : ''}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-faint">{trend.reason}</p>
              </div>
            ))}
            {result.trends.limitations.length > 0 ? (
              <p className="text-[11px] leading-relaxed text-faint">{result.trends.limitations.join(' ')}</p>
            ) : null}
          </div>
        </details>
      ) : null}
    </div>
  )
}
