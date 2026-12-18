import { HttpError } from './http.ts'

export type AnyMetricRecord = Record<string, unknown>

export const SHORTS_MAX_SECONDS = 180
export const DEFAULT_BASELINE_N = 10
export const MIN_BASELINE_VIDEOS = 3
export const MIN_VIEWS_FLOOR = 5000
export const PERIOD_WINDOW_DAYS = 15
export const PERIOD_MATURE_DAYS = 14

export type MaturityCurve = Record<number, number>

export const DEFAULT_MATURITY_CURVE: MaturityCurve = {
  0: 0.2,
  1: 0.35,
  2: 0.45,
  3: 0.52,
  5: 0.61,
  7: 0.68,
  10: 0.75,
  14: 0.82,
  21: 0.91,
  30: 1,
}

export type OutlierBand =
  | 'normal'
  | 'acima_da_media'
  | 'notavel'
  | 'forte_outlier'
  | 'viral'
  | 'mega_outlier'
  | 'sem_baseline'

export const DEFAULT_OUTLIER_BANDS: Array<{ min: number; label: OutlierBand }> = [
  { min: 10, label: 'mega_outlier' },
  { min: 5, label: 'viral' },
  { min: 3, label: 'forte_outlier' },
  { min: 2, label: 'notavel' },
  { min: 1.5, label: 'acima_da_media' },
  { min: 0, label: 'normal' },
]

export type BaselineConfidence = 'alta' | 'media' | 'insuficiente'

export type OutlierStatus =
  | 'outlier_confirmado'
  | 'oportunidade_promissoria'
  | 'dados_insuficientes'

export type UploadMetricInput = {
  video_id: string
  title?: string | null
  view_count: number | null
  published_at: string | null
  duration_seconds: number | null
}

export type BaselineCalculation = {
  baseline_type: 'rolling' | 'period' | 'none'
  baseline_median_views: number | null
  baseline_sample_size: number
  baseline_confidence: BaselineConfidence
  multiplier: number | null
  percent_difference: number | null
  baseline_scope?: 'window' | 'channel' | null
  previous_video_ids: string[]
}

export type SnapshotPoint = {
  captured_at: string
  views: number | null
  likes?: number | null
  comments?: number | null
  channel_subscribers?: number | null
}

export type VelocityMetrics = {
  snapshots_count: number
  last_snapshot_at: string | null
  vph_24h: number | null
  vph_48h: number | null
  views_gained_24h: number | null
  views_gained_48h: number | null
  acceleration: number | null
  recent_momentum: number | null
  has_enough_history: boolean
}

export type PerformanceLevel =
  | 'excepcional'
  | 'acima_do_habitual'
  | 'dentro_do_padrao'
  | 'abaixo_do_habitual'
  | 'dados_insuficientes'

export type OpportunityScoreComponents = {
  editorial_relevance: number | null
  outlier: number | null
  vsr: number | null
  views: number | null
  recency: number | null
  velocity: number | null
  acceleration: number | null
  confidence: number | null
}

export type OpportunityScoreResult = {
  opportunity_score: number
  performance_score: number
  data_confidence: BaselineConfidence
  components: OpportunityScoreComponents
  weights_used: Record<string, number>
}

export type TrendStatus =
  | 'emergente'
  | 'validada'
  | 'promissora'
  | 'sinal_isolado'
  | 'dados_insuficientes'

export type TrendVideoInput = {
  video_id: string
  title: string
  channel_id: string
  published_at: string | null
  outlier: boolean
  outlier_multiplier?: number | null
  views?: number | null
}

export type KeywordTrend = {
  phrase: string
  ngram_size: number
  occurrences: number
  outlier_occurrences: number
  channel_diversity: number
  outlier_lift: number | null
  outlier_rate: number | null
  recency_ratio: number
  current_period_count: number
  previous_period_count: number
  temporal_growth: number | null
  median_outlier_multiplier: number | null
  trend_score: number
  status: TrendStatus
  reason: string
}

export type KeywordTrendResult = {
  trends: KeywordTrend[]
  total_videos: number
  total_outliers: number
  base_outlier_rate: number
  temporal_evidence_available: boolean
  limitations: string[]
}

export type OpportunityMetricsInput = {
  video_id: string
  title?: string | null
  view_count: number | null
  subscriber_count: number | null
  hidden_subscriber_count?: boolean
  published_at: string | null
  duration_seconds: number | null
  channel_uploads: UploadMetricInput[]
  snapshots?: SnapshotPoint[]
  now?: Date
  minViews?: number
  maturityCurve?: MaturityCurve
}

export type OpportunityMetrics = {
  video_id: string
  views: number | null
  subscribers: number | null
  vsr: number | null
  duration_seconds: number | null
  is_short: boolean
  format: 'short' | 'long'
  age_hours: number | null
  age_days: number | null
  views_per_day: number | null
  views_per_hour_lifetime: number | null
  baseline_rolling: BaselineCalculation
  baseline_period: BaselineCalculation
  baseline_used: BaselineCalculation
  outlier_multiplier: number | null
  outlier_age_adjusted: number | null
  maturity_index: number | null
  projected_30d_views: number | null
  outlier_band: OutlierBand
  outlier_status: OutlierStatus
  baseline_confidence: BaselineConfidence
  velocity: VelocityMetrics
  performance_level: PerformanceLevel
  outlier_reasons: string[]
  previous_uploads_available: number
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value)
  }
  return null
}

export function round(value: number, digits = 2): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

export function median(values: number[]): number | null {
  const valid = values.filter((value) => Number.isFinite(value))
  if (valid.length === 0) return null
  const sorted = [...valid].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2
}

export function isShortDuration(durationSeconds: number | null): boolean {
  return durationSeconds !== null && durationSeconds > 0 && durationSeconds <= SHORTS_MAX_SECONDS
}

export function formatOfDuration(durationSeconds: number | null): 'short' | 'long' | 'unknown' {
  if (durationSeconds === null || durationSeconds <= 0) return 'unknown'
  return isShortDuration(durationSeconds) ? 'short' : 'long'
}

export function ageHoursFrom(publishedAt: string | null, now: Date = new Date()): number | null {
  if (!publishedAt) return null
  const time = new Date(publishedAt).getTime()
  if (!Number.isFinite(time)) return null
  return Math.max(0, (now.getTime() - time) / 3600000)
}

export function computeVsr(views: number | null, subscribers: number | null): number | null {
  if (views === null || subscribers === null || subscribers <= 0) return null
  return round(views / subscribers, 3)
}

export function computeViewsPerDay(views: number | null, ageDays: number | null): number | null {
  if (views === null || ageDays === null || ageDays <= 0) return null
  return round(views / Math.max(ageDays, 0.01), 2)
}

export function computeViewsPerHourLifetime(views: number | null, ageHours: number | null): number | null {
  if (views === null || ageHours === null || ageHours <= 0) return null
  return round(views / Math.max(ageHours, 0.25), 2)
}

function validPreviousUploads(
  target: UploadMetricInput,
  uploads: UploadMetricInput[],
  sameFormatOnly: boolean,
): UploadMetricInput[] {
  const targetTime = target.published_at ? new Date(target.published_at).getTime() : null
  const targetFormat = formatOfDuration(target.duration_seconds)
  return uploads
    .filter((candidate) => candidate.video_id !== target.video_id)
    .filter((candidate) => candidate.view_count !== null && (candidate.view_count as number) >= 0)
    .filter((candidate) => {
      if (!targetTime || !candidate.published_at) return false
      const candidateTime = new Date(candidate.published_at).getTime()
      return Number.isFinite(candidateTime) && candidateTime < targetTime
    })
    .filter((candidate) => {
      if (!sameFormatOnly) return true
      const candidateFormat = formatOfDuration(candidate.duration_seconds)
      if (targetFormat === 'unknown' || candidateFormat === 'unknown') return true
      return candidateFormat === targetFormat
    })
    .sort(
      (a, b) =>
        new Date(b.published_at as string).getTime() - new Date(a.published_at as string).getTime(),
    )
}

function baselineConfidenceFor(sampleSize: number): BaselineConfidence {
  if (sampleSize >= MIN_BASELINE_VIDEOS) return 'alta'
  if (sampleSize >= 2) return 'media'
  return 'insuficiente'
}

export function computeRollingBaseline(
  target: UploadMetricInput,
  uploads: UploadMetricInput[],
  windowSize: number = DEFAULT_BASELINE_N,
): BaselineCalculation {
  const previous = validPreviousUploads(target, uploads, true)
  const sample = previous.slice(0, Math.max(1, windowSize))
  const values = sample.map((video) => video.view_count as number)
  const baselineMedian = values.length >= MIN_BASELINE_VIDEOS ? median(values) : null
  const views = target.view_count
  if (baselineMedian === null || baselineMedian <= 0 || views === null) {
    return {
      baseline_type: 'none',
      baseline_median_views: null,
      baseline_sample_size: values.length,
      baseline_confidence: 'insuficiente',
      multiplier: null,
      percent_difference: null,
      previous_video_ids: [],
    }
  }
  const multiplier = round(views / baselineMedian, 2)
  return {
    baseline_type: 'rolling',
    baseline_median_views: Math.round(baselineMedian),
    baseline_sample_size: values.length,
    baseline_confidence: baselineConfidenceFor(values.length),
    multiplier,
    percent_difference: round((multiplier - 1) * 100, 1),
    previous_video_ids: sample.map((video) => video.video_id),
  }
}

export function computePeriodBaseline(
  target: UploadMetricInput,
  uploads: UploadMetricInput[],
  now: Date = new Date(),
  options?: {
    windowDays?: number
    matureDays?: number
    minVideos?: number
    sameFormatOnly?: boolean
  },
): BaselineCalculation {
  const windowDays = options?.windowDays ?? PERIOD_WINDOW_DAYS
  const matureDays = options?.matureDays ?? PERIOD_MATURE_DAYS
  const minVideos = options?.minVideos ?? MIN_BASELINE_VIDEOS
  const sameFormatOnly = options?.sameFormatOnly ?? true
  const targetTime = target.published_at ? new Date(target.published_at).getTime() : null
  const views = target.view_count
  if (!targetTime || views === null) {
    return {
      baseline_type: 'none',
      baseline_median_views: null,
      baseline_sample_size: 0,
      baseline_confidence: 'insuficiente',
      multiplier: null,
      percent_difference: null,
      baseline_scope: null,
      previous_video_ids: [],
    }
  }
  const span = windowDays * 86400000
  const matureBefore = now.getTime() - matureDays * 86400000
  const targetFormat = formatOfDuration(target.duration_seconds)
  const eligible = uploads
    .filter((candidate) => candidate.video_id !== target.video_id)
    .filter((candidate) => candidate.view_count !== null && (candidate.view_count as number) >= 0)
    .filter((candidate) => {
      if (!candidate.published_at) return false
      const time = new Date(candidate.published_at).getTime()
      if (!Number.isFinite(time) || time > matureBefore) return false
      if (!sameFormatOnly) return true
      const candidateFormat = formatOfDuration(candidate.duration_seconds)
      if (targetFormat === 'unknown' || candidateFormat === 'unknown') return true
      return candidateFormat === targetFormat
    })
  const windowPeers = eligible.filter((candidate) => {
    const time = new Date(candidate.published_at as string).getTime()
    return Math.abs(time - targetTime) <= span
  })
  const windowValues = windowPeers.map((video) => video.view_count as number)
  const channelValues = eligible.map((video) => video.view_count as number)
  const useWindow = windowValues.length >= minVideos
  const values = useWindow ? windowValues : channelValues
  const baselineMedian = values.length >= minVideos ? median(values) : null
  if (baselineMedian === null || baselineMedian <= 0) {
    return {
      baseline_type: 'none',
      baseline_median_views: null,
      baseline_sample_size: values.length,
      baseline_confidence: 'insuficiente',
      multiplier: null,
      percent_difference: null,
      baseline_scope: null,
      previous_video_ids: [],
    }
  }
  const multiplier = round(views / baselineMedian, 2)
  const peers = useWindow ? windowPeers : eligible
  return {
    baseline_type: 'period',
    baseline_median_views: Math.round(baselineMedian),
    baseline_sample_size: values.length,
    baseline_confidence: baselineConfidenceFor(values.length),
    multiplier,
    percent_difference: round((multiplier - 1) * 100, 1),
    baseline_scope: useWindow ? 'window' : 'channel',
    previous_video_ids: peers.slice(0, 10).map((video) => video.video_id),
  }
}

export function maturityIndex(ageDays: number | null, curve: MaturityCurve = DEFAULT_MATURITY_CURVE): number | null {
  if (ageDays === null || !Number.isFinite(ageDays)) return null
  if (ageDays <= 0) return curve[0] ?? 0.2
  const maxAge = Math.max(...Object.keys(curve).map(Number))
  if (ageDays >= maxAge) return curve[maxAge] ?? 1
  const keys = Object.keys(curve).map(Number).sort((a, b) => a - b)
  for (let index = 0; index < keys.length - 1; index += 1) {
    const a = keys[index]
    const b = keys[index + 1]
    if (ageDays >= a && ageDays <= b) {
      const weight = b > a ? (ageDays - a) / (b - a) : 0
      return round(curve[a] + weight * (curve[b] - curve[a]), 4)
    }
  }
  return curve[keys[0]] ?? 0.2
}

export function projected30dViews(
  views: number | null,
  ageDays: number | null,
  curve: MaturityCurve = DEFAULT_MATURITY_CURVE,
): number | null {
  if (views === null || ageDays === null) return null
  const maturity = maturityIndex(ageDays, curve)
  if (maturity === null) return null
  return Math.round(views / Math.max(maturity, 0.05))
}

export function ageAdjustedOutlier(
  views: number | null,
  baseline: number | null,
  ageDays: number | null,
  curve: MaturityCurve = DEFAULT_MATURITY_CURVE,
): number | null {
  if (views === null || baseline === null || baseline <= 0 || ageDays === null) return null
  const maturity = maturityIndex(ageDays, curve)
  if (maturity === null) return null
  return round(views / (baseline * Math.max(maturity, 0.05)), 2)
}

export function outlierBand(
  multiplier: number | null,
  bands: Array<{ min: number; label: OutlierBand }> = DEFAULT_OUTLIER_BANDS,
): OutlierBand {
  if (multiplier === null || !Number.isFinite(multiplier)) return 'sem_baseline'
  const sorted = [...bands].sort((a, b) => b.min - a.min)
  for (const band of sorted) {
    if (multiplier >= band.min) return band.label
  }
  return 'normal'
}

export function classifyOutlierStatus(input: {
  multiplier: number | null
  baselineConfidence: BaselineConfidence
  vsr: number | null
  views: number | null
  ageDays: number | null
  viewsPerDay: number | null
  minViews?: number
}): OutlierStatus {
  const minViews = input.minViews ?? MIN_VIEWS_FLOOR
  const enoughViews = input.views !== null && input.views >= minViews
  if (input.baselineConfidence !== 'insuficiente' && input.multiplier !== null && input.multiplier >= 2 && enoughViews) {
    return 'outlier_confirmado'
  }
  if (!enoughViews) return 'dados_insuficientes'
  const strongVsr = input.vsr !== null && input.vsr >= 3
  const strongDaily =
    input.viewsPerDay !== null &&
    input.viewsPerDay >= 500 &&
    input.ageDays !== null &&
    input.ageDays <= 30 &&
    (input.vsr === null ? input.viewsPerDay >= 1000 : input.vsr >= 1.5)
  if (strongVsr || strongDaily) return 'oportunidade_promissoria'
  return 'dados_insuficientes'
}

export function performanceLevelFromBand(band: OutlierBand, status: OutlierStatus): PerformanceLevel {
  if (status === 'dados_insuficientes') return 'dados_insuficientes'
  if (band === 'mega_outlier' || band === 'viral') return 'excepcional'
  if (band === 'forte_outlier' || band === 'notavel') return 'acima_do_habitual'
  if (band === 'normal') return 'dentro_do_padrao'
  if (status === 'oportunidade_promissoria') return 'acima_do_habitual'
  return 'dados_insuficientes'
}

function snapshotTime(point: SnapshotPoint): number | null {
  const time = new Date(point.captured_at).getTime()
  return Number.isFinite(time) ? time : null
}

function snapshotClosestBefore(
  snapshots: SnapshotPoint[],
  targetTime: number,
): SnapshotPoint | null {
  let best: { point: SnapshotPoint; diff: number } | null = null
  for (const point of snapshots) {
    const time = snapshotTime(point)
    if (time === null || time > targetTime) continue
    const diff = targetTime - time
    if (!best || diff < best.diff) best = { point, diff }
  }
  return best?.point ?? null
}

export function computeVelocityMetrics(
  snapshots: SnapshotPoint[],
  now: Date = new Date(),
  lifetimeViews: number | null = null,
  ageHoursLifetime: number | null = null,
): VelocityMetrics {
  const valid = snapshots
    .filter((point) => snapshotTime(point) !== null && point.views !== null)
    .sort((a, b) => (snapshotTime(a) as number) - (snapshotTime(b) as number))
  if (valid.length === 0) {
    return {
      snapshots_count: 0,
      last_snapshot_at: null,
      vph_24h: null,
      vph_48h: null,
      views_gained_24h: null,
      views_gained_48h: null,
      acceleration: null,
      recent_momentum: null,
      has_enough_history: false,
    }
  }
  const latest = valid[valid.length - 1]
  const latestTime = snapshotTime(latest) as number
  const latestViews = latest.views as number
  const nowAllowed = Math.max(latestTime, now.getTime())
  const calculate = (hours: number): { vph: number | null; gained: number | null; start: SnapshotPoint | null } => {
    if (valid.length < 2) return { vph: null, gained: null, start: null }
    const target = nowAllowed - hours * 3600000
    const start = snapshotClosestBefore(valid.slice(0, -1), target)
    if (!start || start.views === null) return { vph: null, gained: null, start: null }
    const startTime = snapshotTime(start) as number
    const deltaHours = (latestTime - startTime) / 3600000
    if (deltaHours <= 0) return { vph: null, gained: null, start }
    const gained = latestViews - (start.views as number)
    return {
      vph: round(Math.max(0, gained) / deltaHours, 2),
      gained: Math.max(0, Math.round(gained)),
      start,
    }
  }
  const w24 = calculate(24)
  const w48 = calculate(48)
  let acceleration: number | null = null
  if (w24.vph !== null && w48.vph !== null && w48.vph > 0) {
    const vphPrevious = round(Math.max(0, (w48.vph * 2) - w24.vph), 2)
    if (vphPrevious > 0) acceleration = round(w24.vph / vphPrevious, 2)
  }
  let recentMomentum: number | null = null
  if (lifetimeViews !== null && ageHoursLifetime !== null && ageHoursLifetime > 0 && w24.vph !== null) {
    const lifetimeVph = lifetimeViews / Math.max(ageHoursLifetime, 1)
    if (lifetimeVph > 0) recentMomentum = round(w24.vph / lifetimeVph, 2)
  }
  return {
    snapshots_count: valid.length,
    last_snapshot_at: latest.captured_at,
    vph_24h: w24.vph,
    vph_48h: w48.vph,
    views_gained_24h: w24.gained,
    views_gained_48h: w48.gained,
    acceleration,
    recent_momentum: recentMomentum,
    has_enough_history: valid.length >= 2,
  }
}

export function computeOpportunityMetrics(input: OpportunityMetricsInput): OpportunityMetrics {
  const now = input.now ?? new Date()
  const minViews = Math.max(MIN_VIEWS_FLOOR, input.minViews ?? MIN_VIEWS_FLOOR)
  const curve = input.maturityCurve ?? DEFAULT_MATURITY_CURVE
  const target: UploadMetricInput = {
    video_id: input.video_id,
    title: input.title ?? null,
    view_count: input.view_count,
    published_at: input.published_at,
    duration_seconds: input.duration_seconds,
  }
  const ageH = ageHoursFrom(input.published_at, now)
  const ageD = ageH !== null ? ageH / 24 : null
  const vsr = computeVsr(input.view_count, input.subscriber_count)
  const viewsPerDay = computeViewsPerDay(input.view_count, ageD)
  const viewsPerHour = computeViewsPerHourLifetime(input.view_count, ageH)
  const rolling = computeRollingBaseline(target, input.channel_uploads, DEFAULT_BASELINE_N)
  const period = computePeriodBaseline(target, input.channel_uploads, now)
  const previousAvailable = validPreviousUploads(target, input.channel_uploads, true).length
  const used = rolling.baseline_type !== 'none' ? rolling : period
  const multiplier = used.multiplier
  const baselineConfidence: BaselineConfidence =
    rolling.baseline_confidence === 'alta' || period.baseline_confidence === 'alta'
      ? 'alta'
      : rolling.baseline_confidence === 'media' || period.baseline_confidence === 'media'
        ? 'media'
        : 'insuficiente'
  const band = outlierBand(multiplier)
  const status = classifyOutlierStatus({
    multiplier,
    baselineConfidence: used.baseline_type === 'none' ? 'insuficiente' : used.baseline_confidence,
    vsr,
    views: input.view_count,
    ageDays: ageD,
    viewsPerDay,
    minViews,
  })
  const maturity = maturityIndex(ageD, curve)
  const projected = projected30dViews(input.view_count, ageD, curve)
  const adjusted = ageAdjustedOutlier(input.view_count, used.baseline_median_views, ageD, curve)
  const velocity = computeVelocityMetrics(input.snapshots ?? [], now, input.view_count, ageH)
  const performanceLevel = performanceLevelFromBand(band, status)
  const reasons: string[] = []
  if (rolling.multiplier !== null && rolling.baseline_median_views !== null) {
    reasons.push(
      `${rolling.multiplier.toLocaleString('pt-BR')}× a mediana das últimas ${rolling.baseline_sample_size} publicações anteriores do próprio canal (${rolling.baseline_median_views.toLocaleString('pt-BR')} views; baseline ${rolling.baseline_confidence})`,
    )
  }
  if (period.multiplier !== null && period.baseline_median_views !== null) {
    reasons.push(
      `${period.multiplier.toLocaleString('pt-BR')}× a mediana de período (${period.baseline_scope === 'window' ? '±15 dias' : 'canal'}): ${period.baseline_median_views.toLocaleString('pt-BR')} views`,
    )
  }
  if (vsr !== null && vsr >= 3) {
    reasons.push(`VSR = ${vsr.toLocaleString('pt-BR')}× visualizações por inscrito (≥ 3×)`)
  }
  if (status === 'oportunidade_promissoria' && used.baseline_type === 'none') {
    reasons.push('Baseline histórico insuficiente (< 3 vídeos anteriores); sinal baseado em VSR/velocidade inicial')
  }
  return {
    video_id: input.video_id,
    views: input.view_count,
    subscribers: input.subscriber_count,
    vsr,
    duration_seconds: input.duration_seconds,
    is_short: isShortDuration(input.duration_seconds),
    format: formatOfDuration(input.duration_seconds) === 'short' ? 'short' : 'long',
    age_hours: ageH !== null ? round(ageH, 2) : null,
    age_days: ageD !== null ? round(ageD, 2) : null,
    views_per_day: viewsPerDay,
    views_per_hour_lifetime: viewsPerHour,
    baseline_rolling: rolling,
    baseline_period: period,
    baseline_used: used,
    outlier_multiplier: multiplier,
    outlier_age_adjusted: adjusted,
    maturity_index: maturity,
    projected_30d_views: projected,
    outlier_band: band,
    outlier_status: status,
    baseline_confidence: baselineConfidence,
    velocity,
    performance_level: performanceLevel,
    outlier_reasons: reasons,
    previous_uploads_available: previousAvailable,
  }
}

export type OpportunityWeights = {
  editorial_relevance: number
  outlier: number
  vsr: number
  views: number
  recency: number
  velocity: number
  acceleration: number
  confidence: number
}

export const DEFAULT_OPPORTUNITY_WEIGHTS: OpportunityWeights = {
  editorial_relevance: 25,
  outlier: 25,
  vsr: 15,
  views: 10,
  recency: 10,
  velocity: 5,
  acceleration: 5,
  confidence: 5,
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function logScore(value: number, ceiling: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0
  return clamp01(Math.log10(value + 1) / Math.log10(ceiling + 1))
}

export function computeOpportunityScore(input: {
  editorial_relevance: 'alta' | 'media' | 'baixa' | 'irrelevante' | null
  metrics: OpportunityMetrics
  weights?: OpportunityWeights
}): OpportunityScoreResult {
  const weights = input.weights ?? DEFAULT_OPPORTUNITY_WEIGHTS
  const m = input.metrics
  const relevance = input.editorial_relevance
  const relevanceValue =
    relevance === 'alta' ? 1 : relevance === 'media' ? 0.55 : relevance === 'baixa' ? 0.2 : 0
  const multiplier = m.outlier_multiplier
  const outlierValue =
    multiplier !== null
      ? clamp01((multiplier - 1) / 9)
      : m.outlier_status === 'oportunidade_promissoria'
        ? 0.45
        : null
  const vsrValue = m.vsr !== null ? logScore(m.vsr, 20) : null
  const viewsValue = m.views !== null ? logScore(m.views, 1_000_000) : null
  const recencyValue =
    m.age_days === null
      ? null
      : m.age_days <= 30
        ? 1
        : m.age_days <= 90
          ? 0.8
          : m.age_days <= 365
            ? 0.5
            : 0.25
  const velocityValue =
    m.velocity.vph_24h !== null && m.views_per_hour_lifetime !== null && m.views_per_hour_lifetime > 0
      ? clamp01(m.velocity.vph_24h / m.views_per_hour_lifetime / 3)
      : m.velocity.vph_24h !== null
        ? clamp01(Math.log10(m.velocity.vph_24h + 1) / 4)
        : null
  const accelerationValue =
    m.velocity.acceleration !== null ? clamp01((m.velocity.acceleration - 0.5) / 2.5) : null
  const confidenceValue =
    m.baseline_confidence === 'alta' ? 1 : m.baseline_confidence === 'media' ? 0.65 : 0.35
  const components: OpportunityScoreComponents = {
    editorial_relevance: relevanceValue,
    outlier: outlierValue,
    vsr: vsrValue,
    views: viewsValue,
    recency: recencyValue,
    velocity: velocityValue,
    acceleration: accelerationValue,
    confidence: confidenceValue,
  }
  const weightsUsed: Record<string, number> = {}
  let weightedSum = 0
  let totalWeight = 0
  for (const [key, weight] of Object.entries(weights) as Array<[keyof OpportunityWeights, number]>) {
    const component = components[key]
    if (component === null || component === undefined) continue
    weightsUsed[key] = weight
    weightedSum += component * weight
    totalWeight += weight
  }
  const opportunityScore = totalWeight > 0 ? Math.round((weightedSum / totalWeight) * 100) : 0
  // Performance score mede apenas força de desempenho, sem relevância editorial.
  const performanceKeys: Array<keyof OpportunityWeights> = [
    'outlier',
    'vsr',
    'views',
    'recency',
    'velocity',
    'acceleration',
    'confidence',
  ]
  let perfSum = 0
  let perfWeight = 0
  for (const key of performanceKeys) {
    const component = components[key]
    if (component === null || component === undefined) continue
    perfSum += component * weights[key]
    perfWeight += weights[key]
  }
  const performanceScore = perfWeight > 0 ? Math.round((perfSum / perfWeight) * 100) : 0
  return {
    opportunity_score: relevance === 'irrelevante' || relevance === null ? 0 : opportunityScore,
    performance_score: performanceScore,
    data_confidence: m.baseline_confidence,
    components,
    weights_used: weightsUsed,
  }
}

// ---------------------------------------------------------------------------
// Tendências (n-grams de títulos) — universal, baseado apenas nos dados coletados
// ---------------------------------------------------------------------------

const TREND_STOPWORDS = new Set([
  'a', 'o', 'as', 'os', 'um', 'uma', 'uns', 'umas', 'de', 'da', 'do', 'das', 'dos',
  'e', 'ou', 'mas', 'para', 'por', 'sobre', 'com', 'sem', 'que', 'como', 'mais',
  'muito', 'muita', 'seu', 'sua', 'seus', 'suas', 'no', 'na', 'nos', 'nas', 'em',
  'ao', 'aos', 'à', 'às', 'the', 'and', 'of', 'for', 'with', 'to', 'in', 'on',
  'you', 'your', 'this', 'that', 'is', 'are', 'was', 'were', 'my', 'me', 'it',
  'não', 'nao', 'voce', 'você', 'eu', 'ele', 'ela', 'eles', 'elas', 'isso',
])

function normalizeTrendToken(token: string): string {
  return token
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

export function extractTitleNgrams(title: string, size: number): string[] {
  const tokens = title
    .split(/\s+/)
    .map(normalizeTrendToken)
    .filter((token) => token.length >= 2 && !TREND_STOPWORDS.has(token) && !/^\d+$/.test(token))
  const phrases = new Set<string>()
  for (let index = 0; index <= tokens.length - size; index += 1) {
    const phrase = tokens.slice(index, index + size).join(' ')
    if (phrase.length >= 3) phrases.add(phrase)
  }
  return Array.from(phrases)
}

export function computeKeywordTrends(
  videos: TrendVideoInput[],
  options?: {
    limit?: number
    minOccurrences?: number
    windowDays?: number
    now?: Date
  },
): KeywordTrendResult {
  const limit = options?.limit ?? 20
  const minOccurrences = options?.minOccurrences ?? 2
  const windowDays = options?.windowDays ?? 90
  const now = options?.now ?? new Date()
  const totalVideos = videos.length
  const outlierVideos = videos.filter((video) => video.outlier)
  const baseOutlierRate = totalVideos > 0 ? outlierVideos.length / totalVideos : 0
  const phraseStats = new Map<
    string,
    {
      phrase: string
      ngram_size: number
      videos: Set<string>
      outlierVideos: Set<string>
      channels: Set<string>
      multipliers: number[]
      currentPeriod: number
      previousPeriod: number
    }
  >()
  const nowTime = now.getTime()
  const windowMs = windowDays * 86400000
  for (const video of videos) {
    const title = video.title ?? ''
    for (let size = 1; size <= 3; size += 1) {
      for (const phrase of extractTitleNgrams(title, size)) {
        const entry =
          phraseStats.get(phrase) ??
          {
            phrase,
            ngram_size: size,
            videos: new Set<string>(),
            outlierVideos: new Set<string>(),
            channels: new Set<string>(),
            multipliers: [],
            currentPeriod: 0,
            previousPeriod: 0,
          }
        if (!entry.videos.has(video.video_id)) {
          entry.videos.add(video.video_id)
          entry.channels.add(video.channel_id)
          if (video.outlier) {
            entry.outlierVideos.add(video.video_id)
            if (video.outlier_multiplier !== null && video.outlier_multiplier !== undefined) {
              entry.multipliers.push(video.outlier_multiplier)
            }
          }
          const published = video.published_at ? new Date(video.published_at).getTime() : null
          if (published !== null && Number.isFinite(published)) {
            const age = nowTime - published
            if (age >= 0 && age <= windowMs) entry.currentPeriod += 1
            else if (age > windowMs && age <= windowMs * 2) entry.previousPeriod += 1
          }
        }
        phraseStats.set(phrase, entry)
      }
    }
  }
  const temporalEvidenceAvailable = videos.some((video) => {
    if (!video.published_at) return false
    const age = nowTime - new Date(video.published_at).getTime()
    return Number.isFinite(age) && age > windowMs
  })
  const trends: KeywordTrend[] = []
  for (const entry of phraseStats.values()) {
    const occurrences = entry.videos.size
    if (occurrences < minOccurrences && entry.outlierVideos.size === 0) continue
    const outlierOccurrences = entry.outlierVideos.size
    const channelDiversity = entry.channels.size
    const outlierRate = occurrences > 0 ? outlierOccurrences / occurrences : null
    const lift =
      baseOutlierRate > 0 && outlierRate !== null ? round(outlierRate / baseOutlierRate, 2) : null
    const recencyRatio = occurrences > 0 ? round(entry.currentPeriod / occurrences, 2) : 0
    const temporalGrowth =
      entry.previousPeriod > 0
        ? round(entry.currentPeriod / entry.previousPeriod, 2)
        : null
    const medMultiplier = median(entry.multipliers)
    const scoreBase =
      Math.log1p(occurrences) *
      (lift ?? 1) *
      (0.5 + 0.5 * recencyRatio) *
      Math.min(2, 0.5 + 0.5 * Math.sqrt(channelDiversity))
    let status: TrendStatus = 'dados_insuficientes'
    let reason = 'Amostra pequena para afirmar tendência.'
    if (occurrences >= minOccurrences && channelDiversity < 2) {
      status = 'sinal_isolado'
      reason = 'Expressão repetida em apenas um canal; não caracteriza tendência de mercado.'
    } else if (
      occurrences >= 2 &&
      channelDiversity >= 2 &&
      temporalGrowth !== null &&
      temporalGrowth >= 1.5 &&
      (lift ?? 0) >= 1.2
    ) {
      status = 'emergente'
      reason = 'Crescimento período a período com diversidade de canais e associação a outliers.'
    } else if (
      occurrences >= 3 &&
      channelDiversity >= 2 &&
      (lift ?? 0) >= 1.5 &&
      recencyRatio >= 0.4
    ) {
      status = 'validada'
      reason = 'Expressão recorrente em vários canais com boa associação a vídeos fora da curva.'
    } else if (
      occurrences >= 2 &&
      channelDiversity >= 2 &&
      ((lift ?? 0) >= 1 || (medMultiplier ?? 0) >= 2)
    ) {
      status = 'promissora'
      reason = 'Sinal promissor em mais de um canal; ainda sem evidência temporal suficiente.'
    } else if (occurrences >= 2 && channelDiversity >= 2) {
      status = 'dados_insuficientes'
      reason = 'Frequência/diversidade ainda sem associação clara a outliers.'
    }
    trends.push({
      phrase: entry.phrase,
      ngram_size: entry.ngram_size,
      occurrences,
      outlier_occurrences: outlierOccurrences,
      channel_diversity: channelDiversity,
      outlier_lift: lift,
      outlier_rate: outlierRate !== null ? round(outlierRate, 2) : null,
      recency_ratio: recencyRatio,
      current_period_count: entry.currentPeriod,
      previous_period_count: entry.previousPeriod,
      temporal_growth: temporalGrowth,
      median_outlier_multiplier: medMultiplier !== null ? round(medMultiplier, 2) : null,
      trend_score: round(scoreBase, 2),
      status,
      reason,
    })
  }
  trends.sort((a, b) => b.trend_score - a.trend_score || b.occurrences - a.occurrences)
  const limitations: string[] = []
  if (!temporalEvidenceAvailable) {
    limitations.push(
      'Não há vídeos de períodos anteriores suficientes na amostra; nenhuma tendência foi classificada como emergente.',
    )
  }
  if (totalVideos < 5) {
    limitations.push('Amostra pequena de vídeos; tendências são indícios, não confirmação de mercado.')
  }
  return {
    trends: trends.slice(0, limit),
    total_videos: totalVideos,
    total_outliers: outlierVideos.length,
    base_outlier_rate: round(baseOutlierRate, 3),
    temporal_evidence_available: temporalEvidenceAvailable,
    limitations,
  }
}

export function assertValidMetricNumber(value: unknown, field: string): number {
  const parsed = toFiniteNumber(value)
  if (parsed === null) throw new HttpError(`Valor inválido para ${field}.`, 400)
  return parsed
}
