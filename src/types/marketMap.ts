import type { Json } from './database'

export type MarketMapVideo = {
  video_id: string
  title: string
  url: string
  channel_id: string
  channel_title: string
  channel_url: string | null
  channel_thumbnail_url: string | null
  subscriber_count: number | null
  hidden_subscriber_count: boolean
  is_small_or_medium: boolean
  published_at: string | null
  thumbnail_url: string | null
  view_count: number | null
  like_count: number | null
  comment_count: number | null
  duration_seconds: number | null
  views_per_subscriber: number | null
  performance_vs_channel_sample: number | null
  outlier: boolean
  outlier_reasons: string[]
  relevance_reason: string
}

export type MarketMapChannel = {
  channel_id: string
  title: string
  handle: string | null
  url: string
  thumbnail_url: string | null
  description: string
  country: string | null
  subscriber_count: number | null
  hidden_subscriber_count: boolean
  video_count: number | null
  view_count: number | null
  stage: string
  is_small_or_medium: boolean
  is_known_competitor: boolean
  videos_analyzed: number
  outlier_count: number
  average_views: number | null
  average_duration_seconds: number | null
  similarity_reason: string
  videos: MarketMapVideo[]
}

export type MarketMapEvidenceItem = {
  name: string
  why: string
  evidence_video_ids: string[]
  evidence_channel_ids: string[]
}

export type MarketMapOpportunity = {
  title: string
  why: string
  basis: 'dados_comprovados' | 'hipotese'
  evidence_video_ids: string[]
  evidence_channel_ids: string[]
  approaches: string[]
  title_suggestions: string[]
}

export type MarketMapFormat = {
  format: string
  why: string
  evidence_video_ids: string[]
}

export type MarketMapResult = {
  channel: {
    youtube_channel_id: string
    db_channel_id: string | null
    title: string
    handle: string | null
    url: string
    description: string | null
    thumbnail_url: string | null
    subscriber_count: number | null
    hidden_subscriber_count: boolean
    video_count: number | null
    view_count: number | null
    is_owned: boolean
  }
  segment: {
    main_segment: string
    subsegments: string[]
    content_formats: string[]
    audience_characteristics: string[]
    competing_channels_and_formats: string[]
    editorial_summary: string
    confidence: string
    evidence: string[]
    search_queries: string[]
  }
  channels: MarketMapChannel[]
  videos: MarketMapVideo[]
  themes: MarketMapEvidenceItem[]
  formats_with_potential: MarketMapFormat[]
  small_channels_with_results: Array<{
    channel_id: string
    why: string
    evidence_video_ids: string[]
  }>
  underexplored_topics: Array<{
    topic: string
    why: string
    basis: 'dados_comprovados' | 'hipotese'
    evidence_video_ids: string[]
    evidence_channel_ids: string[]
  }>
  opportunities: MarketMapOpportunity[]
  risks: string[]
  next_data_to_collect: string[]
  warnings: string[]
  sources_summary: {
    queries_used: string[]
    searches_attempted: number
    searches_succeeded: number
    candidate_channels_found: number
    candidates_enriched: number
    selected_channel_videos: number
    selected_channel_snapshot_fallback: boolean
    deepseek_model: string | null
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}
function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}
function strList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : []
}
function objectList(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isObject) : []
}
function basis(value: unknown): 'dados_comprovados' | 'hipotese' {
  return value === 'dados_comprovados' ? 'dados_comprovados' : 'hipotese'
}

function parseVideo(value: unknown): MarketMapVideo | null {
  if (!isObject(value)) return null
  const id = str(value.video_id)
  const title = str(value.title)
  if (!id || !title) return null
  return {
    video_id: id,
    title,
    url: str(value.url, `https://www.youtube.com/watch?v=${id}`),
    channel_id: str(value.channel_id),
    channel_title: str(value.channel_title),
    channel_url: typeof value.channel_url === 'string' ? value.channel_url : null,
    channel_thumbnail_url:
      typeof value.channel_thumbnail_url === 'string' ? value.channel_thumbnail_url : null,
    subscriber_count: num(value.subscriber_count),
    hidden_subscriber_count: value.hidden_subscriber_count === true,
    is_small_or_medium: value.is_small_or_medium === true,
    published_at: typeof value.published_at === 'string' ? value.published_at : null,
    thumbnail_url: typeof value.thumbnail_url === 'string' ? value.thumbnail_url : null,
    view_count: num(value.view_count),
    like_count: num(value.like_count),
    comment_count: num(value.comment_count),
    duration_seconds: num(value.duration_seconds),
    views_per_subscriber: num(value.views_per_subscriber),
    performance_vs_channel_sample: num(value.performance_vs_channel_sample),
    outlier: value.outlier === true,
    outlier_reasons: strList(value.outlier_reasons),
    relevance_reason: str(value.relevance_reason),
  }
}

function parseVideos(value: unknown): MarketMapVideo[] {
  return objectList(value)
    .map(parseVideo)
    .filter((video): video is MarketMapVideo => video !== null)
}

function parseChannel(value: unknown): MarketMapChannel | null {
  if (!isObject(value)) return null
  const id = str(value.channel_id)
  const title = str(value.title)
  if (!id || !title) return null
  return {
    channel_id: id,
    title,
    handle: typeof value.handle === 'string' ? value.handle : null,
    url: str(value.url, `https://www.youtube.com/channel/${id}`),
    thumbnail_url: typeof value.thumbnail_url === 'string' ? value.thumbnail_url : null,
    description: str(value.description),
    country: typeof value.country === 'string' ? value.country : null,
    subscriber_count: num(value.subscriber_count),
    hidden_subscriber_count: value.hidden_subscriber_count === true,
    video_count: num(value.video_count),
    view_count: num(value.view_count),
    stage: str(value.stage, 'unknown'),
    is_small_or_medium: value.is_small_or_medium === true,
    is_known_competitor: value.is_known_competitor === true,
    videos_analyzed: num(value.videos_analyzed) ?? 0,
    outlier_count: num(value.outlier_count) ?? 0,
    average_views: num(value.average_views),
    average_duration_seconds: num(value.average_duration_seconds),
    similarity_reason: str(value.similarity_reason),
    videos: parseVideos(value.videos),
  }
}

export function parseMarketMapResult(value: Json | null): MarketMapResult | null {
  if (!isObject(value)) return null
  const channelRaw = isObject(value.channel) ? value.channel : {}
  const segmentRaw = isObject(value.segment) ? value.segment : {}
  const sourcesRaw = isObject(value.sources_summary) ? value.sources_summary : {}
  const channelId = str(channelRaw.youtube_channel_id)
  const channelTitle = str(channelRaw.title)
  if (!channelId && !channelTitle) return null
  return {
    channel: {
      youtube_channel_id: channelId,
      db_channel_id: typeof channelRaw.db_channel_id === 'string' ? channelRaw.db_channel_id : null,
      title: channelTitle || 'Canal',
      handle: typeof channelRaw.handle === 'string' ? channelRaw.handle : null,
      url: str(channelRaw.url, `https://www.youtube.com/channel/${channelId}`),
      description: typeof channelRaw.description === 'string' ? channelRaw.description : null,
      thumbnail_url: typeof channelRaw.thumbnail_url === 'string' ? channelRaw.thumbnail_url : null,
      subscriber_count: num(channelRaw.subscriber_count),
      hidden_subscriber_count: channelRaw.hidden_subscriber_count === true,
      video_count: num(channelRaw.video_count),
      view_count: num(channelRaw.view_count),
      is_owned: channelRaw.is_owned === true,
    },
    segment: {
      main_segment: str(segmentRaw.main_segment),
      subsegments: strList(segmentRaw.subsegments),
      content_formats: strList(segmentRaw.content_formats),
      audience_characteristics: strList(segmentRaw.audience_characteristics),
      competing_channels_and_formats: strList(segmentRaw.competing_channels_and_formats),
      editorial_summary: str(segmentRaw.editorial_summary),
      confidence: str(segmentRaw.confidence, 'media'),
      evidence: strList(segmentRaw.evidence),
      search_queries: strList(segmentRaw.search_queries),
    },
    channels: objectList(value.channels)
      .map(parseChannel)
      .filter((channel): channel is MarketMapChannel => channel !== null),
    videos: parseVideos(value.videos),
    themes: objectList(value.themes).map((item) => ({
      name: str(item.name),
      why: str(item.why),
      evidence_video_ids: strList(item.evidence_video_ids),
      evidence_channel_ids: strList(item.evidence_channel_ids),
    })).filter((item) => item.name),
    formats_with_potential: objectList(value.formats_with_potential).map((item) => ({
      format: str(item.format),
      why: str(item.why),
      evidence_video_ids: strList(item.evidence_video_ids),
    })).filter((item) => item.format),
    small_channels_with_results: objectList(value.small_channels_with_results).map((item) => ({
      channel_id: str(item.channel_id),
      why: str(item.why),
      evidence_video_ids: strList(item.evidence_video_ids),
    })).filter((item) => item.channel_id),
    underexplored_topics: objectList(value.underexplored_topics).map((item) => ({
      topic: str(item.topic),
      why: str(item.why),
      basis: basis(item.basis),
      evidence_video_ids: strList(item.evidence_video_ids),
      evidence_channel_ids: strList(item.evidence_channel_ids),
    })).filter((item) => item.topic),
    opportunities: objectList(value.opportunities).map((item) => ({
      title: str(item.title),
      why: str(item.why),
      basis: basis(item.basis),
      evidence_video_ids: strList(item.evidence_video_ids),
      evidence_channel_ids: strList(item.evidence_channel_ids),
      approaches: strList(item.approaches),
      title_suggestions: strList(item.title_suggestions),
    })).filter((item) => item.title),
    risks: strList(value.risks),
    next_data_to_collect: strList(value.next_data_to_collect),
    warnings: strList(value.warnings),
    sources_summary: {
      queries_used: strList(sourcesRaw.queries_used),
      searches_attempted: num(sourcesRaw.searches_attempted) ?? 0,
      searches_succeeded: num(sourcesRaw.searches_succeeded) ?? 0,
      candidate_channels_found: num(sourcesRaw.candidate_channels_found) ?? 0,
      candidates_enriched: num(sourcesRaw.candidates_enriched) ?? 0,
      selected_channel_videos: num(sourcesRaw.selected_channel_videos) ?? 0,
      selected_channel_snapshot_fallback: sourcesRaw.selected_channel_snapshot_fallback === true,
      deepseek_model:
        typeof sourcesRaw.deepseek_model === 'string' ? sourcesRaw.deepseek_model : null,
    },
  }
}
