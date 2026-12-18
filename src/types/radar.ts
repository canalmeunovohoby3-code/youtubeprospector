import type { Json } from './database'

export type RadarKind =
  | 'niche_scan'
  | 'keyword_scan'
  | 'outlier_scan'
  | 'opportunity_scan'

export type RadarCriteria = {
  min_views: number
  min_views_per_subscriber: number
  min_multiplier_vs_channel_sample: number
  small_channel_max_subscribers: number
  channel_sample_min_videos: number
  recent_video_days: number
  recent_min_views_per_day: number
  small_channel_tier_max: number
  medium_channel_tier_max: number
  description: string
}

export type RadarChannelStage = 'novo' | 'pequeno' | 'medio' | 'estabelecido' | 'indefinido'

export type RadarOpportunityIndicator = 'alta' | 'media' | 'baixa'

export type RadarRelevance = 'alta' | 'media' | 'baixa'

export type RadarPerformanceLevel =
  | 'excepcional'
  | 'acima_do_habitual'
  | 'dentro_do_padrao'
  | 'abaixo_do_habitual'
  | 'dados_insuficientes'

export type RadarReferenceType =
  | 'direct_competitor'
  | 'format_reference'
  | 'adjacent'
  | ''

export type RadarChannel = {
  channel_id: string
  title: string
  handle: string | null
  url: string
  thumbnail_url: string | null
  description: string | null
  country: string | null
  published_at: string | null
  subscriber_count: number | null
  hidden_subscriber_count: boolean
  video_count: number | null
  view_count: number | null
  uploads_playlist_id: string | null
  topic_categories: string[]
  classification: Exclude<RadarReferenceType, ''>
  reference_type: Exclude<RadarReferenceType, ''>
  confidence: 'alta' | 'media' | 'baixa'
  relation_summary: string
  detected_niche: string
  detected_formats: string[]
  evidence_video_ids: string[]
  sample_video_titles: string[]
  channel_stage: RadarChannelStage
  growth_status: 'crescendo' | 'estavel' | 'indisponivel'
  growth_multiplier: number | null
  average_views: number | null
  data_origin: string
}

export type RadarVideo = {
  video_id: string
  title: string
  url: string
  channel_id: string
  channel_title: string
  channel_url: string | null
  subscriber_count: number | null
  hidden_subscriber_count: boolean
  published_at: string | null
  thumbnail_url: string | null
  view_count: number | null
  like_count: number | null
  comment_count: number | null
  duration_seconds: number | null
  description: string | null
  views_per_subscriber: number | null
  performance_vs_channel_sample: number | null
  channel_sample_size: number
  channel_baseline_source: 'channel_uploads' | 'query_sample' | 'none'
  channel_age_days: number | null
  channel_video_count: number | null
  channel_stage: RadarChannelStage
  growth_status: 'crescendo' | 'estavel' | 'indisponivel'
  growth_multiplier: number | null
  video_age_days: number | null
  views_per_day: number | null
  opportunity_indicator: RadarOpportunityIndicator
  niche: string
  subniche: string
  strengths: string[]
  attention_reason: string
  outlier: boolean
  outlier_reasons: string[]
  is_small_channel: boolean
  source: string
  category_id: string | null
  video_format: 'long' | 'short' | 'unknown'
  relevance: RadarRelevance
  relevance_reason: string
  editorial_fit: string
  reference_type: RadarReferenceType
  performance_level: RadarPerformanceLevel
  data_origin: string
  cached_at: string | null
  ai_interpretation: boolean
  outlier_status: RadarOutlierStatus
  outlier_band: string
  outlier_multiplier: number | null
  baseline_median_views: number | null
  baseline_sample_size: number
  baseline_confidence: 'alta' | 'media' | 'insuficiente'
  baseline_type: string | null
  outlier_age_adjusted: number | null
  maturity_index: number | null
  projected_30d_views: number | null
  vph_24h: number | null
  vph_48h: number | null
  views_gained_24h: number | null
  acceleration: number | null
  snapshots_count: number
  last_snapshot_at: string | null
  opportunity_score: number | null
  performance_score: number | null
}

export type RadarWebSource = {
  title: string | null
  url: string
  description: string | null
  source: string
}

export type RadarAnalysis = {
  summary: string
  themes: Array<{
    name: string
    why: string
    evidence_video_ids: string[]
    evidence_urls: string[]
  }>
  keywords: Array<{
    term: string
    intent: string
    opportunity: string
  }>
  opportunities: Array<{
    title: string
    why: string
    evidence_video_ids: string[]
    approaches: string[]
    title_suggestions: string[]
  }>
  risks: string[]
  next_data_to_collect: string[]
}

export type RadarRecommendationPriority =
  | 'alta_prioridade'
  | 'boa_oportunidade'
  | 'oportunidade_experimental'

export type RadarRecommendationScoreLevel = 'alta' | 'media' | 'baixa'

export type RadarRecommendationOpportunityType =
  | 'tema_validado'
  | 'fora_da_curva'
  | 'tendencia_emergente'
  | 'lacuna_de_conteudo'
  | 'novo_angulo'
  | 'oportunidade_de_formato'
  | 'adaptacao'

export type RadarRecommendationChannelRef = {
  channel_id: string
  title: string
  url: string
  thumbnail_url: string | null
  classification: string
  confidence: string
  relation_summary: string
  subscriber_count: number | null
  video_count: number | null
}

export type RadarRecommendationVideoRef = {
  video_id: string
  title: string
  url: string
  thumbnail_url: string | null
  channel_id: string
  channel_title: string
  subscriber_count: number | null
  view_count: number | null
  published_at: string | null
  relevance: string
  performance_level: string
  outlier: boolean
  reference_type: string
  strengths: string[]
  attention_reason: string
}

export type RadarRecommendation = {
  id: string
  idea: string
  suggested_title: string
  why_it_can_work: string
  opportunity_type: RadarRecommendationOpportunityType
  opportunity_signals: string[]
  channel_fit: string
  differential: string
  estimated_potential: {
    level: 'alto' | 'medio' | 'experimental'
    justification: string
    confidence: RadarRecommendationScoreLevel
  }
  scores: {
    editorial_relevance: RadarRecommendationScoreLevel
    audience_interest: RadarRecommendationScoreLevel
    differentiation: RadarRecommendationScoreLevel
    production_viability: RadarRecommendationScoreLevel
    analysis_confidence: RadarRecommendationScoreLevel
  }
  priority: RadarRecommendationPriority
  references: {
    channels: RadarRecommendationChannelRef[]
    videos: RadarRecommendationVideoRef[]
  }
}

export type RadarOutlierStatus =
  | 'outlier_confirmado'
  | 'oportunidade_promissoria'
  | 'dados_insuficientes'

export type RadarFunnelStep = {
  step: string
  label: string
  remaining: number
  excluded: number
}

export type RadarTrendItem = {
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
  status: string
  reason: string
}

export type RadarTrendsResult = {
  trends: RadarTrendItem[]
  total_videos: number
  total_outliers: number
  base_outlier_rate: number
  temporal_evidence_available: boolean
  limitations: string[]
}

export type RadarRecommendationStatus =
  | 'ok'
  | 'insufficient_data'
  | 'failed'
  | 'not_generated'

export type RadarResult = {
  query: string
  kind: string
  criteria: RadarCriteria
  videos: RadarVideo[]
  outliers: RadarVideo[]
  queries_used: string[]
  channel_id: string | null
  channel_profile_used: boolean
  channels: RadarChannel[]
  exclusions: Record<string, number>
  cache: {
    used: boolean
    cached_channels: number
    cached_videos: number
    latest_captured_at: string | null
    sources: string[]
  }
  profile_generated_at: string | null
  filters_applied: {
    video_format: string | null
    period_days: number | null
    channel_size: string | null
    min_views: number | null
    max_views: number | null
    min_vsr: number | null
    min_outlier_multiplier: number | null
    require_confident_baseline: boolean
    min_subscribers: number | null
    max_subscribers: number | null
    query_override: string | null
  }
  funnel: {
    steps: RadarFunnelStep[]
    exclusions: Record<string, number>
  } | null
  trends: RadarTrendsResult | null
  recommendations: RadarRecommendation[]
  recommendation_status: RadarRecommendationStatus
  recommendation_note: string | null
  recommendation_generated_at: string | null
  recommendation_history_used: number
  recommendation_model: string | null
  web_sources: RadarWebSource[]
  analysis: RadarAnalysis | null
  warnings: string[]
  no_results: boolean
  sources_summary: {
    youtube_videos: number
    youtube_channels: number
    direct_competitors: number
    format_references: number
    adjacent_channels: number
    firecrawl_sources: number
    deepseek_used: boolean
    deepseek_model: string | null
    auto_profile: boolean
    profile_niche: string | null
    profile_confidence: string | null
    video_format: string | null
    period_days: number | null
    channel_size: string | null
    cache_used: boolean
  }
}

const DEFAULT_CRITERIA: RadarCriteria = {
  min_views: 5000,
  min_views_per_subscriber: 3,
  min_multiplier_vs_channel_sample: 2,
  small_channel_max_subscribers: 100000,
  channel_sample_min_videos: 2,
  recent_video_days: 30,
  recent_min_views_per_day: 500,
  small_channel_tier_max: 10000,
  medium_channel_tier_max: 100000,
  description: '',
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function objectArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> => isObject(item))
    : []
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function asBoolean(value: unknown): boolean {
  return value === true
}

function asStringArray(value: unknown, limit = 50): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim())
    .slice(0, limit)
}

function parseCriteria(value: unknown): RadarCriteria {
  if (!isObject(value)) return DEFAULT_CRITERIA
  return {
    min_views: asNumber(value.min_views) ?? DEFAULT_CRITERIA.min_views,
    min_views_per_subscriber:
      asNumber(value.min_views_per_subscriber) ?? DEFAULT_CRITERIA.min_views_per_subscriber,
    min_multiplier_vs_channel_sample:
      asNumber(value.min_multiplier_vs_channel_sample) ??
      DEFAULT_CRITERIA.min_multiplier_vs_channel_sample,
    small_channel_max_subscribers:
      asNumber(value.small_channel_max_subscribers) ??
      DEFAULT_CRITERIA.small_channel_max_subscribers,
    channel_sample_min_videos:
      asNumber(value.channel_sample_min_videos) ?? DEFAULT_CRITERIA.channel_sample_min_videos,
    recent_video_days:
      asNumber(value.recent_video_days) ?? DEFAULT_CRITERIA.recent_video_days,
    recent_min_views_per_day:
      asNumber(value.recent_min_views_per_day) ?? DEFAULT_CRITERIA.recent_min_views_per_day,
    small_channel_tier_max:
      asNumber(value.small_channel_tier_max) ?? DEFAULT_CRITERIA.small_channel_tier_max,
    medium_channel_tier_max:
      asNumber(value.medium_channel_tier_max) ?? DEFAULT_CRITERIA.medium_channel_tier_max,
    description: asString(value.description),
  }
}

function channelStage(value: unknown): RadarChannelStage {
  return value === 'novo' || value === 'pequeno' || value === 'medio' || value === 'estabelecido'
    ? value
    : 'indefinido'
}

function growthStatus(value: unknown): RadarVideo['growth_status'] {
  return value === 'crescendo' || value === 'estavel' ? value : 'indisponivel'
}

function opportunityIndicator(value: unknown): RadarOpportunityIndicator {
  return value === 'alta' || value === 'media' ? value : 'baixa'
}

function baselineSource(value: unknown): RadarVideo['channel_baseline_source'] {
  return value === 'channel_uploads' || value === 'query_sample' ? value : 'none'
}

function relevanceLevel(value: unknown): RadarRelevance {
  return value === 'alta' || value === 'media' || value === 'baixa' ? value : 'media'
}

function performanceLevel(value: unknown): RadarPerformanceLevel {
  return value === 'excepcional' ||
    value === 'acima_do_habitual' ||
    value === 'dentro_do_padrao' ||
    value === 'abaixo_do_habitual'
    ? value
    : 'dados_insuficientes'
}

function referenceType(value: unknown): RadarReferenceType {
  return value === 'direct_competitor' ||
    value === 'format_reference' ||
    value === 'adjacent'
    ? value
    : ''
}

function videoFormat(value: unknown, duration: number | null): RadarVideo['video_format'] {
  if (value === 'long' || value === 'short') return value
  if (duration === null || duration <= 0) return 'unknown'
  return duration <= 180 ? 'short' : 'long'
}

function parseChannel(value: unknown): RadarChannel | null {
  if (!isObject(value)) return null
  const channelId = asString(value.channel_id)
  const title = asString(value.title)
  if (!channelId || !title) return null
  const rawClass = value.classification ?? value.reference_type
  const classification: RadarChannel['classification'] =
    rawClass === 'format_reference' || rawClass === 'adjacent' ? rawClass : 'direct_competitor'
  return {
    channel_id: channelId,
    title,
    handle: typeof value.handle === 'string' ? value.handle : null,
    url: asString(value.url, `https://www.youtube.com/channel/${channelId}`),
    thumbnail_url: typeof value.thumbnail_url === 'string' ? value.thumbnail_url : null,
    description: typeof value.description === 'string' ? value.description : null,
    country: typeof value.country === 'string' ? value.country : null,
    published_at: typeof value.published_at === 'string' ? value.published_at : null,
    subscriber_count: asNumber(value.subscriber_count),
    hidden_subscriber_count: asBoolean(value.hidden_subscriber_count),
    video_count: asNumber(value.video_count),
    view_count: asNumber(value.view_count),
    uploads_playlist_id: typeof value.uploads_playlist_id === 'string' ? value.uploads_playlist_id : null,
    topic_categories: asStringArray(value.topic_categories, 10),
    classification,
    reference_type: classification,
    confidence: value.confidence === 'alta' || value.confidence === 'baixa' ? value.confidence : 'media',
    relation_summary: asString(value.relation_summary ?? value.similarity_reason).trim(),
    detected_niche: asString(value.detected_niche).trim(),
    detected_formats: asStringArray(value.detected_formats, 10),
    evidence_video_ids: asStringArray(value.evidence_video_ids, 10),
    sample_video_titles: asStringArray(value.sample_video_titles, 10),
    channel_stage: channelStage(value.channel_stage),
    growth_status: growthStatus(value.growth_status),
    growth_multiplier: asNumber(value.growth_multiplier),
    average_views: asNumber(value.average_views),
    data_origin: asString(value.data_origin, 'youtube_data_api_v3'),
  }
}

function parseVideo(value: unknown): RadarVideo | null {
  if (!isObject(value)) return null
  const videoId = asString(value.video_id)
  const title = asString(value.title)
  if (!videoId || !title) return null
  const durationSeconds = asNumber(value.duration_seconds)
  return {
    video_id: videoId,
    title,
    url: asString(value.url, `https://www.youtube.com/watch?v=${videoId}`),
    channel_id: asString(value.channel_id),
    channel_title: asString(value.channel_title, 'Canal não informado'),
    channel_url: typeof value.channel_url === 'string' ? value.channel_url : null,
    subscriber_count: asNumber(value.subscriber_count),
    hidden_subscriber_count: asBoolean(value.hidden_subscriber_count),
    published_at: typeof value.published_at === 'string' ? value.published_at : null,
    thumbnail_url: typeof value.thumbnail_url === 'string' ? value.thumbnail_url : null,
    view_count: asNumber(value.view_count),
    like_count: asNumber(value.like_count),
    comment_count: asNumber(value.comment_count),
    duration_seconds: durationSeconds,
    description: typeof value.description === 'string' ? value.description : null,
    views_per_subscriber: asNumber(value.views_per_subscriber),
    performance_vs_channel_sample: asNumber(value.performance_vs_channel_sample),
    channel_sample_size: asNumber(value.channel_sample_size) ?? 0,
    channel_baseline_source: baselineSource(value.channel_baseline_source),
    channel_age_days: asNumber(value.channel_age_days),
    channel_video_count: asNumber(value.channel_video_count),
    channel_stage: channelStage(value.channel_stage),
    growth_status: growthStatus(value.growth_status),
    growth_multiplier: asNumber(value.growth_multiplier),
    video_age_days: asNumber(value.video_age_days),
    views_per_day: asNumber(value.views_per_day),
    opportunity_indicator: opportunityIndicator(value.opportunity_indicator),
    niche: asString(value.niche).trim(),
    subniche: asString(value.subniche).trim(),
    strengths: asStringArray(value.strengths, 6),
    attention_reason: asString(value.attention_reason).trim(),
    outlier: asBoolean(value.outlier),
    outlier_reasons: asStringArray(value.outlier_reasons, 10),
    is_small_channel: asBoolean(value.is_small_channel),
    source: asString(value.source, 'youtube_data_api_v3'),
    category_id: typeof value.category_id === 'string' ? value.category_id : null,
    video_format: videoFormat(value.video_format, durationSeconds),
    relevance: relevanceLevel(value.relevance),
    relevance_reason: asString(value.relevance_reason).trim(),
    editorial_fit: asString(value.editorial_fit).trim(),
    reference_type: referenceType(value.reference_type),
    performance_level: performanceLevel(value.performance_level),
    data_origin: asString(value.data_origin, 'youtube_data_api_v3'),
    cached_at: typeof value.cached_at === 'string' ? value.cached_at : null,
    ai_interpretation: asBoolean(value.ai_interpretation),
    outlier_status:
      value.outlier_status === 'outlier_confirmado' ||
      value.outlier_status === 'oportunidade_promissoria'
        ? value.outlier_status
        : asBoolean(value.outlier)
          ? 'outlier_confirmado'
          : 'dados_insuficientes',
    outlier_band: asString(value.outlier_band),
    outlier_multiplier:
      asNumber(value.outlier_multiplier) ?? asNumber(value.performance_vs_channel_sample),
    baseline_median_views: asNumber(value.baseline_median_views),
    baseline_sample_size: asNumber(value.baseline_sample_size) ?? asNumber(value.channel_sample_size) ?? 0,
    baseline_confidence:
      value.baseline_confidence === 'alta' || value.baseline_confidence === 'media'
        ? value.baseline_confidence
        : 'insuficiente',
    baseline_type: typeof value.baseline_type === 'string' ? value.baseline_type : null,
    outlier_age_adjusted: asNumber(value.outlier_age_adjusted),
    maturity_index: asNumber(value.maturity_index),
    projected_30d_views: asNumber(value.projected_30d_views),
    vph_24h: asNumber(value.vph_24h),
    vph_48h: asNumber(value.vph_48h),
    views_gained_24h: asNumber(value.views_gained_24h),
    acceleration: asNumber(value.acceleration),
    snapshots_count: asNumber(value.snapshots_count) ?? 0,
    last_snapshot_at: typeof value.last_snapshot_at === 'string' ? value.last_snapshot_at : null,
    opportunity_score: asNumber(value.opportunity_score),
    performance_score: asNumber(value.performance_score),
  }
}

function parseAnalysis(value: unknown): RadarAnalysis | null {
  if (!isObject(value)) return null
  const summary = asString(value.summary).trim()
  if (!summary) return null
  const themes = objectArray(value.themes)
    .map((item) => ({
      name: asString(item.name).trim(),
      why: asString(item.why).trim(),
      evidence_video_ids: asStringArray(item.evidence_video_ids, 10),
      evidence_urls: asStringArray(item.evidence_urls, 10),
    }))
    .filter((item) => item.name.length > 0)
  const keywords = objectArray(value.keywords)
    .map((item) => ({
      term: asString(item.term).trim(),
      intent: asString(item.intent).trim(),
      opportunity: asString(item.opportunity).trim(),
    }))
    .filter((item) => item.term.length > 0)
  const opportunities = objectArray(value.opportunities)
    .map((item) => ({
      title: asString(item.title).trim(),
      why: asString(item.why).trim(),
      evidence_video_ids: asStringArray(item.evidence_video_ids, 10),
      approaches: asStringArray(item.approaches, 10),
      title_suggestions: asStringArray(item.title_suggestions, 10),
    }))
    .filter((item) => item.title.length > 0)
  return {
    summary,
    themes,
    keywords,
    opportunities,
    risks: asStringArray(value.risks, 20),
    next_data_to_collect: asStringArray(value.next_data_to_collect, 20),
  }
}

function recommendationScoreLevel(value: unknown): RadarRecommendationScoreLevel {
  return value === 'alta' || value === 'media' ? value : 'baixa'
}

function recommendationPriority(value: unknown): RadarRecommendationPriority {
  return value === 'alta_prioridade' || value === 'oportunidade_experimental'
    ? value
    : 'boa_oportunidade'
}

function recommendationOpportunityType(value: unknown): RadarRecommendationOpportunityType {
  return value === 'tema_validado' ||
    value === 'fora_da_curva' ||
    value === 'tendencia_emergente' ||
    value === 'lacuna_de_conteudo' ||
    value === 'novo_angulo' ||
    value === 'oportunidade_de_formato' ||
    value === 'adaptacao'
    ? value
    : 'novo_angulo'
}

function parseRecommendationChannelRef(value: unknown): RadarRecommendationChannelRef | null {
  if (!isObject(value)) return null
  const channelId = asString(value.channel_id)
  const title = asString(value.title)
  if (!channelId || !title) return null
  return {
    channel_id: channelId,
    title,
    url: asString(value.url, `https://www.youtube.com/channel/${channelId}`),
    thumbnail_url: typeof value.thumbnail_url === 'string' ? value.thumbnail_url : null,
    classification: asString(value.classification),
    confidence: asString(value.confidence),
    relation_summary: asString(value.relation_summary),
    subscriber_count: asNumber(value.subscriber_count),
    video_count: asNumber(value.video_count),
  }
}

function parseRecommendationVideoRef(value: unknown): RadarRecommendationVideoRef | null {
  if (!isObject(value)) return null
  const videoId = asString(value.video_id)
  const title = asString(value.title)
  if (!videoId || !title) return null
  return {
    video_id: videoId,
    title,
    url: asString(value.url, `https://www.youtube.com/watch?v=${videoId}`),
    thumbnail_url: typeof value.thumbnail_url === 'string' ? value.thumbnail_url : null,
    channel_id: asString(value.channel_id),
    channel_title: asString(value.channel_title, 'Canal'),
    subscriber_count: asNumber(value.subscriber_count),
    view_count: asNumber(value.view_count),
    published_at: typeof value.published_at === 'string' ? value.published_at : null,
    relevance: asString(value.relevance),
    performance_level: asString(value.performance_level),
    outlier: asBoolean(value.outlier),
    reference_type: asString(value.reference_type),
    strengths: asStringArray(value.strengths, 6),
    attention_reason: asString(value.attention_reason),
  }
}

function parseRecommendation(value: unknown, index: number): RadarRecommendation | null {
  if (!isObject(value)) return null
  const suggestedTitle = asString(value.suggested_title).trim()
  const idea = asString(value.idea).trim()
  if (!suggestedTitle || !idea) return null
  const scoresRaw = isObject(value.scores) ? value.scores : {}
  const potentialRaw = isObject(value.estimated_potential) ? value.estimated_potential : {}
  const referencesRaw = isObject(value.references) ? value.references : {}
  return {
    id: asString(value.id).trim() || `recommendation-${index + 1}`,
    idea,
    suggested_title: suggestedTitle,
    why_it_can_work: asString(value.why_it_can_work).trim(),
    opportunity_type: recommendationOpportunityType(value.opportunity_type),
    opportunity_signals: asStringArray(value.opportunity_signals, 6),
    channel_fit: asString(value.channel_fit).trim(),
    differential: asString(value.differential).trim(),
    estimated_potential: {
      level:
        potentialRaw.level === 'alto' || potentialRaw.level === 'medio'
          ? potentialRaw.level
          : 'experimental',
      justification: asString(potentialRaw.justification).trim(),
      confidence: recommendationScoreLevel(potentialRaw.confidence),
    },
    scores: {
      editorial_relevance: recommendationScoreLevel(scoresRaw.editorial_relevance),
      audience_interest: recommendationScoreLevel(scoresRaw.audience_interest),
      differentiation: recommendationScoreLevel(scoresRaw.differentiation),
      production_viability: recommendationScoreLevel(scoresRaw.production_viability),
      analysis_confidence: recommendationScoreLevel(scoresRaw.analysis_confidence),
    },
    priority: recommendationPriority(value.priority),
    references: {
      channels: objectArray(referencesRaw.channels)
        .map(parseRecommendationChannelRef)
        .filter((item): item is RadarRecommendationChannelRef => item !== null),
      videos: objectArray(referencesRaw.videos)
        .map(parseRecommendationVideoRef)
        .filter((item): item is RadarRecommendationVideoRef => item !== null),
    },
  }
}

export function parseRadarResult(value: Json | null): RadarResult | null {
  if (!isObject(value)) return null
  const videos = Array.isArray(value.videos)
    ? value.videos.map(parseVideo).filter((video): video is RadarVideo => video !== null)
    : []
  const webSources: RadarWebSource[] = objectArray(value.web_sources)
    .map((item) => ({
      title: typeof item.title === 'string' ? item.title : null,
      url: asString(item.url),
      description: typeof item.description === 'string' ? item.description : null,
      source: asString(item.source, 'firecrawl'),
    }))
    .filter((item) => /^https?:\/\//i.test(item.url))
  const summary = isObject(value.sources_summary) ? value.sources_summary : {}
  const channels = objectArray(value.channels)
    .map(parseChannel)
    .filter((channel): channel is RadarChannel => channel !== null)
  const exclusionsRaw = isObject(value.exclusions) ? value.exclusions : {}
  const exclusions: Record<string, number> = {}
  for (const [key, item] of Object.entries(exclusionsRaw)) {
    const num = asNumber(item)
    if (num !== null) exclusions[key] = num
  }
  const cacheRaw = isObject(value.cache) ? value.cache : {}
  const filtersRaw = isObject(value.filters_applied) ? value.filters_applied : {}
  const funnelRaw = isObject(value.funnel) ? value.funnel : null
  const funnel = funnelRaw
    ? {
        steps: objectArray(funnelRaw.steps)
          .filter(isObject)
          .map((step) => ({
            step: asString(step.step),
            label: asString(step.label),
            remaining: asNumber(step.remaining) ?? 0,
            excluded: asNumber(step.excluded) ?? 0,
          })),
        exclusions: (() => {
          const out: Record<string, number> = {}
          if (isObject(funnelRaw.exclusions)) {
            for (const [key, item] of Object.entries(funnelRaw.exclusions)) {
              const num = asNumber(item)
              if (num !== null) out[key] = num
            }
          }
          return out
        })(),
      }
    : null
  const trendsRaw = isObject(value.trends) ? value.trends : null
  const trends = trendsRaw
    ? {
        trends: objectArray(trendsRaw.trends)
          .filter(isObject)
          .map((item) => ({
            phrase: asString(item.phrase),
            ngram_size: asNumber(item.ngram_size) ?? 1,
            occurrences: asNumber(item.occurrences) ?? 0,
            outlier_occurrences: asNumber(item.outlier_occurrences) ?? 0,
            channel_diversity: asNumber(item.channel_diversity) ?? 0,
            outlier_lift: asNumber(item.outlier_lift),
            outlier_rate: asNumber(item.outlier_rate),
            recency_ratio: asNumber(item.recency_ratio) ?? 0,
            current_period_count: asNumber(item.current_period_count) ?? 0,
            previous_period_count: asNumber(item.previous_period_count) ?? 0,
            temporal_growth: asNumber(item.temporal_growth),
            median_outlier_multiplier: asNumber(item.median_outlier_multiplier),
            trend_score: asNumber(item.trend_score) ?? 0,
            status: asString(item.status),
            reason: asString(item.reason),
          }))
          .filter((item) => item.phrase.length > 0),
        total_videos: asNumber(trendsRaw.total_videos) ?? 0,
        total_outliers: asNumber(trendsRaw.total_outliers) ?? 0,
        base_outlier_rate: asNumber(trendsRaw.base_outlier_rate) ?? 0,
        temporal_evidence_available: asBoolean(trendsRaw.temporal_evidence_available),
        limitations: asStringArray(trendsRaw.limitations, 6),
      }
    : null
  const recommendations = objectArray(value.recommendations)
    .map(parseRecommendation)
    .filter((item): item is RadarRecommendation => item !== null)
  const rawRecommendationStatus = asString(value.recommendation_status)
  const recommendationStatus: RadarRecommendationStatus =
    rawRecommendationStatus === 'ok' ||
    rawRecommendationStatus === 'insufficient_data' ||
    rawRecommendationStatus === 'failed'
      ? rawRecommendationStatus
      : value.recommendations !== undefined
        ? recommendations.length > 0
          ? 'ok'
          : 'insufficient_data'
        : 'not_generated'
  return {
    query: asString(value.query),
    kind: asString(value.kind),
    criteria: parseCriteria(value.criteria),
    videos,
    outliers: videos.filter((video) => video.outlier),
    queries_used: asStringArray(value.queries_used, 12),
    channel_id: typeof value.channel_id === 'string' ? value.channel_id : null,
    channel_profile_used: asBoolean(value.channel_profile_used),
    channels,
    exclusions,
    cache: {
      used: asBoolean(cacheRaw.used),
      cached_channels: asNumber(cacheRaw.cached_channels) ?? 0,
      cached_videos: asNumber(cacheRaw.cached_videos) ?? 0,
      latest_captured_at:
        typeof cacheRaw.latest_captured_at === 'string' ? cacheRaw.latest_captured_at : null,
      sources: asStringArray(cacheRaw.sources, 10),
    },
    profile_generated_at:
      typeof value.profile_generated_at === 'string' ? value.profile_generated_at : null,
    filters_applied: {
      video_format: typeof filtersRaw.video_format === 'string' ? filtersRaw.video_format : null,
      period_days: asNumber(filtersRaw.period_days),
      channel_size: typeof filtersRaw.channel_size === 'string' ? filtersRaw.channel_size : null,
      min_views: asNumber(filtersRaw.min_views),
      max_views: asNumber(filtersRaw.max_views),
      min_vsr: asNumber(filtersRaw.min_vsr),
      min_outlier_multiplier: asNumber(filtersRaw.min_outlier_multiplier),
      require_confident_baseline: asBoolean(filtersRaw.require_confident_baseline),
      min_subscribers: asNumber(filtersRaw.min_subscribers),
      max_subscribers: asNumber(filtersRaw.max_subscribers),
      query_override: typeof filtersRaw.query_override === 'string' ? filtersRaw.query_override : null,
    },
    funnel,
    trends,
    recommendations,
    recommendation_status: recommendationStatus,
    recommendation_note:
      typeof value.recommendation_note === 'string' ? value.recommendation_note : null,
    recommendation_generated_at:
      typeof value.recommendation_generated_at === 'string'
        ? value.recommendation_generated_at
        : null,
    recommendation_history_used: asNumber(value.recommendation_history_used) ?? 0,
    recommendation_model:
      typeof value.recommendation_model === 'string' ? value.recommendation_model : null,
    web_sources: webSources,
    analysis: parseAnalysis(value.analysis),
    warnings: asStringArray(value.warnings, 20),
    no_results: asBoolean(value.no_results),
    sources_summary: {
      youtube_videos: asNumber(summary.youtube_videos) ?? videos.length,
      youtube_channels: asNumber(summary.youtube_channels) ?? channels.length,
      direct_competitors:
        asNumber(summary.direct_competitors) ??
        channels.filter((channel) => channel.classification === 'direct_competitor').length,
      format_references:
        asNumber(summary.format_references) ??
        channels.filter((channel) => channel.classification === 'format_reference').length,
      adjacent_channels:
        asNumber(summary.adjacent_channels) ??
        channels.filter((channel) => channel.classification === 'adjacent').length,
      firecrawl_sources: asNumber(summary.firecrawl_sources) ?? webSources.length,
      deepseek_used: asBoolean(summary.deepseek_used),
      deepseek_model:
        typeof summary.deepseek_model === 'string' ? summary.deepseek_model : null,
      auto_profile: asBoolean(summary.auto_profile),
      profile_niche:
        typeof summary.profile_niche === 'string' ? summary.profile_niche : null,
      profile_confidence:
        typeof summary.profile_confidence === 'string' ? summary.profile_confidence : null,
      video_format: typeof summary.video_format === 'string' ? summary.video_format : null,
      period_days: asNumber(summary.period_days),
      channel_size: typeof summary.channel_size === 'string' ? summary.channel_size : null,
      cache_used: asBoolean(summary.cache_used),
    },
  }
}
