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

export type RadarResult = {
  query: string
  kind: string
  criteria: RadarCriteria
  videos: RadarVideo[]
  outliers: RadarVideo[]
  queries_used: string[]
  channel_id: string | null
  channel_profile_used: boolean
  web_sources: RadarWebSource[]
  analysis: RadarAnalysis | null
  warnings: string[]
  no_results: boolean
  sources_summary: {
    youtube_videos: number
    firecrawl_sources: number
    deepseek_used: boolean
    deepseek_model: string | null
    auto_profile: boolean
    profile_niche: string | null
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

function parseVideo(value: unknown): RadarVideo | null {
  if (!isObject(value)) return null
  const videoId = asString(value.video_id)
  const title = asString(value.title)
  if (!videoId || !title) return null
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
    duration_seconds: asNumber(value.duration_seconds),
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
  return {
    query: asString(value.query),
    kind: asString(value.kind),
    criteria: parseCriteria(value.criteria),
    videos,
    outliers: videos.filter((video) => video.outlier),
    queries_used: asStringArray(value.queries_used, 10),
    channel_id: typeof value.channel_id === 'string' ? value.channel_id : null,
    channel_profile_used: asBoolean(value.channel_profile_used),
    web_sources: webSources,
    analysis: parseAnalysis(value.analysis),
    warnings: asStringArray(value.warnings, 20),
    no_results: asBoolean(value.no_results),
    sources_summary: {
      youtube_videos: asNumber(summary.youtube_videos) ?? videos.length,
      firecrawl_sources: asNumber(summary.firecrawl_sources) ?? webSources.length,
      deepseek_used: asBoolean(summary.deepseek_used),
      deepseek_model:
        typeof summary.deepseek_model === 'string' ? summary.deepseek_model : null,
      auto_profile: asBoolean(summary.auto_profile),
      profile_niche:
        typeof summary.profile_niche === 'string' ? summary.profile_niche : null,
    },
  }
}
