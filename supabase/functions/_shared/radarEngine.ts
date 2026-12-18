import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import { buildSystemPrompt, getAgent } from './agents.ts'
import {
  MAX_SEARCH_QUERY_LENGTH,
  buildRadarQueryPlan,
  cleanText,
  computeOpportunityIndicator,
  isRecord,
  matchesVideoFormat,
  median,
  normalizePerformanceLevel,
  normalizeRelevance,
  numberOrNull,
  parseYoutubeDuration,
  performanceRank,
  relevanceRank,
  round2,
  shortenSearchQuery,
  stringList,
  uniqueStrings,
  type AnyRecord,
  type PerformanceLevel,
  type RadarVideoFormat,
  type RelevanceLevel,
} from './channelIntelligence.ts'
import {
  MIN_VIEWS_FLOOR,
  computeKeywordTrends,
  computeOpportunityMetrics,
  computeOpportunityScore,
  performanceLevelFromBand,
  type OpportunityMetrics,
  type SnapshotPoint,
} from './youtubeMetrics.ts'
import { deepseekChat } from './deepseek.ts'
import { HttpError, sanitizeErrorMessage } from './http.ts'
import {
  OUTLIER_CRITERIA,
  type RadarAnalysis,
  type RadarChannel,
  type RadarChannelClassification,
  type RadarKind,
  type RadarVideo,
} from './marketRadar.ts'
import type { RadarRecommendation, RecommendationStatus } from './recommendationEngine.ts'
import { parseModelJsonObject } from './studioHelpers.ts'
import { youtubeApi } from './youtube.ts'

type YouTubeSearchResponse = {
  items?: Array<{
    id?: { channelId?: string; videoId?: string }
    snippet?: {
      channelId?: string
      title?: string
      description?: string
      publishedAt?: string
      thumbnails?: { high?: { url?: string }; medium?: { url?: string }; default?: { url?: string } }
    }
  }>
}

type YouTubeVideoItem = {
  id?: string
  snippet?: {
    title?: string
    description?: string
    channelId?: string
    channelTitle?: string
    publishedAt?: string
    categoryId?: string
    tags?: string[]
    thumbnails?: { high?: { url?: string }; medium?: { url?: string }; default?: { url?: string } }
  }
  statistics?: {
    viewCount?: string
    likeCount?: string
    commentCount?: string
    hiddenSubscriberCount?: boolean
    subscriberCount?: string
    videoCount?: string
  }
  contentDetails?: { duration?: string; relatedPlaylists?: { uploads?: string } }
}

type YouTubeChannelItem = {
  id?: string
  snippet?: {
    title?: string
    description?: string
    customUrl?: string
    country?: string
    publishedAt?: string
    thumbnails?: { high?: { url?: string }; medium?: { url?: string }; default?: { url?: string } }
  }
  statistics?: {
    hiddenSubscriberCount?: boolean
    subscriberCount?: string
    videoCount?: string
    viewCount?: string
  }
  contentDetails?: { relatedPlaylists?: { uploads?: string } }
  topicDetails?: { topicCategories?: string[] }
}

type PlaylistResponse = {
  items?: Array<{
    contentDetails?: { videoId?: string; videoPublishedAt?: string }
    snippet?: { resourceId?: { videoId?: string }; publishedAt?: string }
  }>
}

type RawVideo = {
  video_id: string
  title: string
  url: string
  channel_id: string
  channel_title: string
  channel_url: string | null
  thumbnail_url: string | null
  description: string | null
  published_at: string | null
  duration_seconds: number | null
  view_count: number | null
  like_count: number | null
  comment_count: number | null
  category_id: string | null
  tags: string[]
}

function selectAssessmentSample(uploads: RawVideo[]): RawVideo[] {
  const longs = uploads.filter((video) => videoFormatOf(video as unknown as AnyRecord) !== 'short')
  const shorts = uploads.filter((video) => videoFormatOf(video as unknown as AnyRecord) === 'short')
  const selected: RawVideo[] = []
  const seen = new Set<string>()
  for (const video of [...longs.slice(0, 6), ...shorts.slice(0, 2), ...uploads]) {
    if (seen.has(video.video_id)) continue
    seen.add(video.video_id)
    selected.push(video)
    if (selected.length >= 8) break
  }
  return selected
}

type EnrichedChannel = RadarChannel & {
  uploads: RawVideo[]
  sample_views: number[]
  growth_status: RadarVideo['growth_status']
  growth_multiplier: number | null
  baseline_median: number | null
  channel_age_days: number | null
}

type EvaluatedCandidate = RadarVideo & {
  _channel: EnrichedChannel
  _baseline_source: RadarVideo['channel_baseline_source']
  _metrics: OpportunityMetrics
  _raw: RawVideo
}

export type RadarEngineOptions = {
  client: SupabaseClient
  channelId: string | null
  channelContext: Record<string, unknown> | null
  profile: Record<string, unknown> | null
  overrideQuery: string
  kind: RadarKind
  ownYoutubeChannelIds: string[]
  videoFormat: RadarVideoFormat
  periodDays: number | null
  channelSize: string | null
  minViews: number | null
  maxViews: number | null
  minVsr: number | null
  minOutlierMultiplier: number | null
  requireConfidentBaseline: boolean
  minSubscribers: number | null
  maxSubscribers: number | null
}

export type RadarEngineResult = {
  channels: RadarChannel[]
  videos: RadarVideo[]
  outliers: RadarVideo[]
  analysis: RadarAnalysis
  criteria: typeof OUTLIER_CRITERIA
  queries_used: string[]
  search_orders: string[]
  warnings: string[]
  exclusions: Record<string, number>
  cache: {
    used: boolean
    cached_channels: number
    cached_videos: number
    latest_captured_at: string | null
    sources: string[]
  }
  profile_generated_at: string | null
  filters_applied: Record<string, unknown>
  recommendations: RadarRecommendation[]
  recommendation_status: RecommendationStatus
  recommendation_note: string | null
  recommendation_generated_at: string | null
  recommendation_history_used: number
  recommendation_model: string | null
  funnel: {
    steps: Array<{ step: string; label: string; remaining: number; excluded: number }>
    exclusions: Record<string, number>
  }
  trends: ReturnType<typeof computeKeywordTrends>
  model: string | null
  usage: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } | null
}

const MUSIC_TOPIC_HINT = /music|música|musical|song|singer|artist|band|clipe|videoclipe/i

function parseCount(value: unknown): number | null {
  return numberOrNull(value)
}

function videoFormatOf(video: AnyRecord): 'long' | 'short' | 'unknown' {
  const duration = numberOrNull(video.duration_seconds)
  if (duration === null || duration <= 0) return 'unknown'
  return duration <= 180 ? 'short' : 'long'
}

function channelStage(subscribers: number | null, ageDays: number | null, videoCount: number | null): RadarVideo['channel_stage'] {
  if ((ageDays !== null && ageDays <= 180) || (videoCount !== null && videoCount <= 5)) return 'novo'
  if (subscribers !== null) {
    if (subscribers <= OUTLIER_CRITERIA.small_channel_tier_max) return 'pequeno'
    if (subscribers <= OUTLIER_CRITERIA.medium_channel_tier_max) return 'medio'
    return 'estabelecido'
  }
  return 'indefinido'
}

function ageDaysFromDate(value: string | null): number | null {
  if (!value) return null
  const time = new Date(value).getTime()
  if (!Number.isFinite(time)) return null
  return Math.max(0, Math.round((Date.now() - time) / 86400000))
}

function growthFromUploads(uploads: RawVideo[]): {
  status: RadarVideo['growth_status']
  multiplier: number | null
} {
  const withDates = uploads
    .filter((video) => video.published_at && typeof video.view_count === 'number')
    .sort(
      (a, b) =>
        new Date(b.published_at as string).getTime() - new Date(a.published_at as string).getTime(),
    )
  if (withDates.length < 6) return { status: 'indisponivel', multiplier: null }
  const recent = withDates.slice(0, 3).map((video) => video.view_count as number)
  const older = withDates.slice(3).map((video) => video.view_count as number)
  const olderMedian = median(older)
  if (!(olderMedian > 0)) return { status: 'indisponivel', multiplier: null }
  const multiplier = round2(median(recent) / olderMedian)
  return { status: multiplier >= 1.5 ? 'crescendo' : 'estavel', multiplier }
}

function mapRawVideo(item: YouTubeVideoItem, fallbackChannel?: { id: string; title: string; url: string }): RawVideo | null {
  const id = typeof item.id === 'string' ? item.id : ''
  const snippet = item.snippet ?? {}
  const title = typeof snippet.title === 'string' ? snippet.title.trim() : ''
  if (!id || !title) return null
  const channelId = typeof snippet.channelId === 'string' ? snippet.channelId : fallbackChannel?.id ?? ''
  const thumb = snippet.thumbnails?.high?.url ?? snippet.thumbnails?.medium?.url ?? snippet.thumbnails?.default?.url ?? null
  return {
    video_id: id,
    title,
    url: `https://www.youtube.com/watch?v=${id}`,
    channel_id: channelId,
    channel_title: typeof snippet.channelTitle === 'string' ? snippet.channelTitle : fallbackChannel?.title ?? 'Canal',
    channel_url: fallbackChannel?.url ?? null,
    thumbnail_url: typeof thumb === 'string' && thumb ? thumb : null,
    description: typeof snippet.description === 'string' ? snippet.description.slice(0, 1200) : null,
    published_at: typeof snippet.publishedAt === 'string' ? snippet.publishedAt : null,
    duration_seconds: parseYoutubeDuration(item.contentDetails?.duration),
    view_count: parseCount(item.statistics?.viewCount),
    like_count: parseCount(item.statistics?.likeCount),
    comment_count: parseCount(item.statistics?.commentCount),
    category_id: typeof snippet.categoryId === 'string' ? snippet.categoryId : null,
    tags: Array.isArray(snippet.tags) ? snippet.tags.slice(0, 12) : [],
  }
}

function buildBaseVideo(
  video: RawVideo,
  channel: EnrichedChannel,
  snapshots: SnapshotPoint[] = [],
  minViews: number = MIN_VIEWS_FLOOR,
): EvaluatedCandidate {
  const subscriptions = channel.subscriber_count
  const uploadInputs = channel.uploads.map((upload) => ({
    video_id: upload.video_id,
    title: upload.title,
    view_count: upload.view_count,
    published_at: upload.published_at,
    duration_seconds: upload.duration_seconds,
  }))
  const metrics = computeOpportunityMetrics({
    video_id: video.video_id,
    title: video.title,
    view_count: video.view_count,
    subscriber_count: subscriptions,
    hidden_subscriber_count: channel.hidden_subscriber_count,
    published_at: video.published_at,
    duration_seconds: video.duration_seconds,
    channel_uploads: uploadInputs,
    snapshots,
    minViews,
  })
  const baseline = metrics.baseline_used
  const isConfirmed = metrics.outlier_status === 'outlier_confirmado'
  const isSmall = subscriptions !== null && subscriptions <= OUTLIER_CRITERIA.small_channel_max_subscribers
  return {
    video_id: video.video_id,
    title: video.title,
    url: video.url,
    channel_id: video.channel_id,
    channel_title: channel.title || video.channel_title,
    channel_url: channel.url,
    subscriber_count: subscriptions,
    hidden_subscriber_count: channel.hidden_subscriber_count,
    published_at: video.published_at,
    thumbnail_url: video.thumbnail_url,
    view_count: video.view_count,
    like_count: video.like_count,
    comment_count: video.comment_count,
    duration_seconds: video.duration_seconds,
    description: video.description,
    views_per_subscriber: metrics.vsr,
    performance_vs_channel_sample: metrics.outlier_multiplier,
    channel_sample_size: baseline.baseline_sample_size,
    channel_baseline_source: baseline.baseline_type !== 'none' ? 'channel_uploads' : 'none',
    channel_age_days: channel.channel_age_days,
    channel_video_count: channel.video_count,
    channel_stage: channel.channel_stage,
    growth_status: channel.growth_status,
    growth_multiplier: channel.growth_multiplier,
    video_age_days: metrics.age_days,
    views_per_day: metrics.views_per_day,
    opportunity_indicator: 'baixa',
    niche: '',
    subniche: '',
    strengths: [],
    attention_reason: '',
    outlier: isConfirmed,
    outlier_reasons: metrics.outlier_reasons,
    outlier_status: metrics.outlier_status,
    outlier_band: metrics.outlier_band,
    outlier_multiplier: metrics.outlier_multiplier,
    baseline_median_views: baseline.baseline_median_views,
    baseline_sample_size: baseline.baseline_sample_size,
    baseline_confidence: metrics.baseline_confidence,
    baseline_type: baseline.baseline_type,
    outlier_age_adjusted: metrics.outlier_age_adjusted,
    maturity_index: metrics.maturity_index,
    projected_30d_views: metrics.projected_30d_views,
    vph_24h: metrics.velocity.vph_24h,
    vph_48h: metrics.velocity.vph_48h,
    views_gained_24h: metrics.velocity.views_gained_24h,
    acceleration: metrics.velocity.acceleration,
    snapshots_count: metrics.velocity.snapshots_count,
    last_snapshot_at: metrics.velocity.last_snapshot_at,
    is_small_channel: isSmall,
    source: 'youtube_data_api_v3',
    category_id: video.category_id,
    video_format: videoFormatOf({ ...video, duration_seconds: video.duration_seconds }),
    reference_type: channel.reference_type,
    performance_level: metrics.performance_level,
    data_origin: 'youtube_data_api_v3',
    ai_interpretation: false,
    _channel: channel,
    _baseline_source: baseline.baseline_type !== 'none' ? 'channel_uploads' : 'none',
    _metrics: metrics,
    _raw: video,
  }
}

function deterministicStrengths(video: EvaluatedCandidate): string[] {
  const strengths: string[] = []
  if (video.outlier_reasons.length > 0) strengths.push('Desempenho acima do padrão habitual do próprio canal')
  if (video.views_per_subscriber !== null && video.views_per_subscriber >= 3) {
    strengths.push(`${video.views_per_subscriber.toLocaleString('pt-BR')}× visualizações por inscrito`)
  }
  if (video.performance_vs_channel_sample !== null && video.performance_vs_channel_sample >= 2) {
    strengths.push(`${video.performance_vs_channel_sample.toLocaleString('pt-BR')}× a mediana do canal`)
  }
  if (video.is_small_channel) strengths.push('Resultado expressivo em canal pequeno/médio')
  if (video.growth_status === 'crescendo') strengths.push('Canal com sinal recente de crescimento')
  if (strengths.length === 0 && video.performance_level && video.performance_level !== 'dados_insuficientes') {
    strengths.push('Desempenho dentro do padrão do canal')
  }
  return Array.from(new Set(strengths)).slice(0, 4)
}

function computeOpportunity(relevance: RelevanceLevel, performance: PerformanceLevel): RadarVideo['opportunity_indicator'] {
  return computeOpportunityIndicator(relevance, performance)
}

async function loadCache(client: SupabaseClient, channelId: string | null): Promise<{
  channels: Map<string, RadarChannel>
  videos: Map<string, RadarVideo>
  sources: string[]
  latest_captured_at: string | null
}> {
  const channels = new Map<string, RadarChannel>()
  const videos = new Map<string, RadarVideo>()
  const sources: string[] = []
  let latestCapturedAt: string | null = null
  if (!channelId) return { channels, videos, sources, latest_captured_at: null }
  // Validade do cache: somente execuções dos últimos 7 dias.
  const cutoff = new Date(Date.now() - 7 * 86400000).toISOString()
  const { data } = await client
    .from('research_runs')
    .select('id,kind,result,created_at')
    .eq('channel_id', channelId)
    .in('kind', ['channel_map', 'market_radar'])
    .eq('status', 'completed')
    .gte('created_at', cutoff)
    .order('created_at', { ascending: false })
    .limit(3)
  for (const row of data ?? []) {
    const result = isRecord(row.result) ? row.result : null
    if (!result) continue
    const capturedAt = typeof row.created_at === 'string' ? row.created_at : null
    if (!latestCapturedAt && capturedAt) latestCapturedAt = capturedAt
    sources.push(`${String(row.kind)}:${String(row.id).slice(0, 8)}`)
    if (Array.isArray(result.channels)) {
      for (const raw of result.channels) {
        if (!isRecord(raw) || typeof raw.channel_id !== 'string' || channels.has(raw.channel_id)) continue
        const mappedClassification =
          raw.classification === 'direct_competitor' ||
          raw.classification === 'format_reference' ||
          raw.classification === 'adjacent'
            ? raw.classification
            : raw.channel_category === 'format_reference'
              ? 'format_reference'
              : 'direct_competitor'
        channels.set(raw.channel_id, {
          channel_id: raw.channel_id,
          title: cleanText(raw.title, 240) || 'Canal',
          handle: cleanText(raw.handle, 120) || null,
          url: cleanText(raw.url, 500) || `https://www.youtube.com/channel/${raw.channel_id}`,
          thumbnail_url: cleanText(raw.thumbnail_url, 500) || null,
          description: cleanText(raw.description, 1000) || null,
          country: cleanText(raw.country, 40) || null,
          published_at: cleanText(raw.published_at, 60) || null,
          subscriber_count: numberOrNull(raw.subscriber_count),
          hidden_subscriber_count: raw.hidden_subscriber_count === true,
          video_count: numberOrNull(raw.video_count),
          view_count: numberOrNull(raw.view_count),
          uploads_playlist_id: cleanText(raw.uploads_playlist_id, 120) || null,
          topic_categories: stringList(raw.topic_categories, 8, 180),
          classification: mappedClassification,
          reference_type: mappedClassification,
          confidence: raw.confidence === 'alta' || raw.confidence === 'baixa' ? raw.confidence : 'media',
          relation_summary: cleanText(raw.relation_summary ?? raw.similarity_reason, 700),
          detected_niche: cleanText(raw.detected_niche, 180),
          detected_formats: stringList(raw.detected_formats, 8, 140),
          evidence_video_ids: stringList(raw.evidence_video_ids, 8, 80),
          sample_video_titles: stringList(raw.sample_video_titles, 8, 180),
          channel_stage:
            raw.channel_stage === 'novo' ||
            raw.channel_stage === 'pequeno' ||
            raw.channel_stage === 'medio' ||
            raw.channel_stage === 'estabelecido'
              ? raw.channel_stage
              : 'indefinido',
          growth_status:
            raw.growth_status === 'crescendo' || raw.growth_status === 'estavel'
              ? raw.growth_status
              : 'indisponivel',
          growth_multiplier: numberOrNull(raw.growth_multiplier),
          average_views: numberOrNull(raw.average_views),
          data_origin: 'youtube_data_api_v3',
        })
      }
    }
    if (Array.isArray(result.videos)) {
      for (const raw of result.videos) {
        if (!isRecord(raw) || typeof raw.video_id !== 'string' || typeof raw.title !== 'string') continue
        if (videos.has(raw.video_id)) continue
        if (typeof raw.channel_id !== 'string') continue
        videos.set(raw.video_id, {
          video_id: raw.video_id,
          title: cleanText(raw.title, 300),
          url: cleanText(raw.url, 500) || `https://www.youtube.com/watch?v=${raw.video_id}`,
          channel_id: raw.channel_id,
          channel_title: cleanText(raw.channel_title, 200),
          channel_url: cleanText(raw.channel_url, 500) || null,
          subscriber_count: numberOrNull(raw.subscriber_count),
          hidden_subscriber_count: raw.hidden_subscriber_count === true,
          published_at: cleanText(raw.published_at, 60) || null,
          thumbnail_url: cleanText(raw.thumbnail_url, 500) || null,
          view_count: numberOrNull(raw.view_count),
          like_count: numberOrNull(raw.like_count),
          comment_count: numberOrNull(raw.comment_count),
          duration_seconds: numberOrNull(raw.duration_seconds),
          description: cleanText(raw.description, 1200) || null,
          views_per_subscriber: numberOrNull(raw.views_per_subscriber),
          performance_vs_channel_sample: numberOrNull(raw.performance_vs_channel_sample),
          channel_sample_size: numberOrNull(raw.channel_sample_size) ?? 0,
          channel_baseline_source:
            raw.channel_baseline_source === 'channel_uploads' ? 'channel_uploads' : 'none',
          channel_age_days: numberOrNull(raw.channel_age_days),
          channel_video_count: numberOrNull(raw.channel_video_count),
          channel_stage:
            raw.channel_stage === 'novo' ||
            raw.channel_stage === 'pequeno' ||
            raw.channel_stage === 'medio' ||
            raw.channel_stage === 'estabelecido'
              ? raw.channel_stage
              : 'indefinido',
          growth_status:
            raw.growth_status === 'crescendo' || raw.growth_status === 'estavel'
              ? raw.growth_status
              : 'indisponivel',
          growth_multiplier: numberOrNull(raw.growth_multiplier),
          video_age_days: numberOrNull(raw.video_age_days),
          views_per_day: numberOrNull(raw.views_per_day),
          opportunity_indicator:
            raw.opportunity_indicator === 'alta' || raw.opportunity_indicator === 'media'
              ? raw.opportunity_indicator
              : 'baixa',
          niche: cleanText(raw.niche, 160),
          subniche: cleanText(raw.subniche, 160),
          strengths: stringList(raw.strengths, 6, 180),
          attention_reason: cleanText(raw.attention_reason, 500),
          outlier: raw.outlier === true,
          outlier_reasons: stringList(raw.outlier_reasons, 8, 300),
          is_small_channel: raw.is_small_channel === true,
          source: 'youtube_data_api_v3',
          category_id: cleanText(raw.category_id, 20) || null,
          video_format: videoFormatOf(raw),
          relevance:
            raw.relevance === 'alta' || raw.relevance === 'media' || raw.relevance === 'baixa'
              ? raw.relevance
              : undefined,
          relevance_reason: cleanText(raw.relevance_reason, 500),
          editorial_fit: cleanText(raw.editorial_fit, 500),
          reference_type:
            raw.reference_type === 'direct_competitor' ||
            raw.reference_type === 'format_reference' ||
            raw.reference_type === 'adjacent'
              ? raw.reference_type
              : undefined,
          performance_level: normalizePerformanceLevel(raw.performance_level),
          data_origin: 'cache',
          cached_at: capturedAt,
          ai_interpretation: raw.ai_interpretation === true,
        })
      }
    }
  }
  return { channels, videos, sources, latest_captured_at: latestCapturedAt }
}

async function discoverChannelIds(queries: {
  direct: string[]
  format: string[]
  adjacent: string[]
}, ownIds: Set<string>, hasRichCache: boolean, overrideQuery = ''): Promise<{
  channelIds: string[]
  queriesUsed: string[]
  warnings: string[]
  orders: string[]
}> {
  // Orçamento controlado de busca (100 unidades cada): até 3 buscas de canais + 1 de vídeos (ou 0 com cache rico).
  // Consultas cobrem nicho/pilar + referência de formato; a busca de vídeos usa um pilar/formato adicional para diversidade.
  const channelQueries = uniqueStrings(
    [
      ...queries.direct.slice(0, 2),
      ...(queries.format[0] ? [queries.format[0]] : [queries.direct[2] ?? '']),
    ],
    3,
    MAX_SEARCH_QUERY_LENGTH,
  )
  const channelQuerySet = new Set(channelQueries)
  const overrideShort = shortenSearchQuery(overrideQuery, MAX_SEARCH_QUERY_LENGTH)
  const videoQueryCandidate = hasRichCache
    ? ''
    : overrideShort && !channelQuerySet.has(overrideShort)
      ? overrideShort
      : queries.format[0]
        ? queries.direct[2] ?? queries.direct[3] ?? queries.format[1] ?? ''
        : queries.direct[3] ?? queries.format[1] ?? queries.direct[0] ?? ''
  const videoQueries = videoQueryCandidate && !channelQuerySet.has(videoQueryCandidate)
    ? uniqueStrings([videoQueryCandidate], 1, MAX_SEARCH_QUERY_LENGTH)
    : []
  const channelIds: string[] = []
  const seen = new Set<string>()
  const queriesUsed: string[] = []
  const warnings: string[] = []
  const add = (id: string | undefined | null) => {
    if (!id || ownIds.has(id) || seen.has(id)) return
    seen.add(id)
    channelIds.push(id)
  }
  const orders: string[] = []

  const channelSearches = await Promise.allSettled(
    channelQueries.map(async (query) => {
      const safeQuery = shortenSearchQuery(query, MAX_SEARCH_QUERY_LENGTH)
      if (!safeQuery) throw new Error(`Consulta inválida ou longa demais (${query.length} caracteres)`)
      if (safeQuery !== query) {
        warnings.push(
          `Consulta de canal ajustada automaticamente para respeitar 120 caracteres: "${query.slice(0, 70)}…" → "${safeQuery}"`,
        )
      }
      const response = await youtubeApi<YouTubeSearchResponse>('search', {
        part: 'snippet',
        type: 'channel',
        q: safeQuery,
        maxResults: '8',
      })
      return { query: safeQuery, response }
    }),
  )
  for (const settled of channelSearches) {
    if (settled.status === 'fulfilled') {
      queriesUsed.push(settled.value.query)
      orders.push('channel_search')
      for (const item of settled.value.response.items ?? []) {
        add(item.id?.channelId ?? item.snippet?.channelId)
      }
    } else {
      warnings.push(
        `Busca de canais falhou (${sanitizeErrorMessage(settled.reason)}).`.slice(0, 240),
      )
    }
  }

  const videoSearches = await Promise.allSettled(
    videoQueries.map(async (query) => {
      const safeQuery = shortenSearchQuery(query, MAX_SEARCH_QUERY_LENGTH)
      if (!safeQuery) throw new Error(`Consulta inválida ou longa demais (${query.length} caracteres)`)
      if (safeQuery !== query) {
        warnings.push(
          `Consulta de vídeos ajustada automaticamente para respeitar 120 caracteres: "${query.slice(0, 70)}…" → "${safeQuery}"`,
        )
      }
      const response = await youtubeApi<YouTubeSearchResponse>('search', {
        part: 'snippet',
        type: 'video',
        q: safeQuery,
        maxResults: '12',
        order: 'relevance',
      })
      return { query: safeQuery, response }
    }),
  )
  for (const settled of videoSearches) {
    if (settled.status === 'fulfilled') {
      queriesUsed.push(settled.value.query)
      orders.push('video_search')
      for (const item of settled.value.response.items ?? []) {
        add(item.snippet?.channelId)
      }
    } else {
      warnings.push(
        `Busca de vídeos falhou (${sanitizeErrorMessage(settled.reason)}).`.slice(0, 240),
      )
    }
  }
  return { channelIds, queriesUsed, warnings, orders }
}

async function fetchChannelsBatch(
  channelIds: string[],
): Promise<{ items: Map<string, YouTubeChannelItem>; warning: string | null }> {
  const items = new Map<string, YouTubeChannelItem>()
  if (channelIds.length === 0) return { items, warning: null }
  try {
    const response = await youtubeApi<{ items?: YouTubeChannelItem[] }>('channels', {
      part: 'snippet,statistics,contentDetails,topicDetails',
      id: channelIds.join(','),
      maxResults: String(Math.min(50, channelIds.length)),
    })
    for (const item of response.items ?? []) {
      if (typeof item.id === 'string' && item.id) items.set(item.id, item)
    }
    return { items, warning: null }
  } catch (error) {
    return {
      items,
      warning: `Não foi possível carregar dados públicos dos canais candidatos: ${sanitizeErrorMessage(error)}`.slice(0, 240),
    }
  }
}

async function enrichChannel(
  channelId: string,
  ownIds: Set<string>,
  prefetched: YouTubeChannelItem | undefined,
): Promise<{ channel: EnrichedChannel | null; warning: string | null; reason?: string }> {
  if (ownIds.has(channelId)) return { channel: null, warning: null, reason: 'own_channel' }
  const item: YouTubeChannelItem | null = prefetched ?? null
  if (!item?.id) return { channel: null, warning: null, reason: 'channel_not_found' }
  const snippet = item.snippet ?? {}
  const hidden = Boolean(item.statistics?.hiddenSubscriberCount)
  const subscribers = hidden ? null : parseCount(item.statistics?.subscriberCount)
  const rawCustom = typeof snippet.customUrl === 'string' ? snippet.customUrl.trim() : ''
  const handle = rawCustom ? (rawCustom.startsWith('@') ? rawCustom : `@${rawCustom}`) : null
  const uploadsPlaylist = item.contentDetails?.relatedPlaylists?.uploads ?? null
  const uploads: RawVideo[] = []
  if (uploadsPlaylist) {
    try {
      // 25 uploads recentes (mesma unidade de cota que 12) para não perder vídeos longos em canais com muitos Shorts.
      const playlist = await youtubeApi<PlaylistResponse>('playlistItems', {
        part: 'snippet,contentDetails',
        playlistId: uploadsPlaylist,
        maxResults: '25',
      })
      const ids = Array.from(
        new Set(
          (playlist.items ?? [])
            .map((entry) => entry.contentDetails?.videoId ?? entry.snippet?.resourceId?.videoId)
            .filter((id): id is string => typeof id === 'string' && id.length > 0),
        ),
      ).slice(0, 25)
      if (ids.length > 0) {
        const videosResponse = await youtubeApi<{ items?: YouTubeVideoItem[] }>('videos', {
          part: 'snippet,statistics,contentDetails',
          id: ids.join(','),
          maxResults: String(ids.length),
        })
        for (const videoItem of videosResponse.items ?? []) {
          const mapped = mapRawVideo(videoItem, { id: channelId, title: snippet.title ?? 'Canal', url: `https://www.youtube.com/channel/${channelId}` })
          if (mapped) uploads.push(mapped)
        }
      }
    } catch (error) {
      return {
        channel: null,
        warning: `Não foi possível analisar uploads recentes de um canal candidato: ${sanitizeErrorMessage(error)}`.slice(0, 240),
        reason: 'uploads_fetch_failed',
      }
    }
  }
  const publishedAt = typeof snippet.publishedAt === 'string' ? snippet.publishedAt : null
  const channelAge = ageDaysFromDate(publishedAt)
  const videoCount = parseCount(item.statistics?.videoCount)
  const growth = growthFromUploads(uploads)
  const sampleViews = uploads.map((video) => video.view_count).filter((value): value is number => value !== null)
  const stage = channelStage(subscribers, channelAge, videoCount)
  const url = handle ? `https://www.youtube.com/${handle}` : `https://www.youtube.com/channel/${channelId}`
  const channel: EnrichedChannel = {
    channel_id: channelId,
    title: typeof snippet.title === 'string' && snippet.title.trim() ? snippet.title.trim() : channelId,
    handle,
    url,
    thumbnail_url:
      snippet.thumbnails?.high?.url ?? snippet.thumbnails?.medium?.url ?? snippet.thumbnails?.default?.url ?? null,
    description: typeof snippet.description === 'string' ? snippet.description.slice(0, 1200) : null,
    country: typeof snippet.country === 'string' ? snippet.country : null,
    published_at: publishedAt,
    subscriber_count: subscribers,
    hidden_subscriber_count: hidden,
    video_count: videoCount,
    view_count: parseCount(item.statistics?.viewCount),
    uploads_playlist_id: uploadsPlaylist,
    topic_categories: stringList(item.topicDetails?.topicCategories, 8, 200),
    classification: 'irrelevant',
    reference_type: 'irrelevant' as RadarChannel['reference_type'],
    confidence: 'baixa',
    relation_summary: '',
    detected_niche: '',
    detected_formats: [],
    evidence_video_ids: [],
    sample_video_titles: uploads.slice(0, 6).map((video) => video.title),
    channel_stage: stage,
    growth_status: growth.status,
    growth_multiplier: growth.multiplier,
    average_views: sampleViews.length > 0 ? Math.round(sampleViews.reduce((sum, value) => sum + value, 0) / sampleViews.length) : null,
    data_origin: 'youtube_data_api_v3',
    uploads,
    sample_views: sampleViews,
    baseline_median: sampleViews.length > 0 ? median(sampleViews) : null,
    channel_age_days: channelAge,
  }
  return { channel, warning: null }
}

async function classifyChannelsWithAI(input: {
  profile: Record<string, unknown> | null
  channels: EnrichedChannel[]
  context: Record<string, unknown> | null
}): Promise<{
  assessments: Map<string, {
    classification: RadarChannel['classification']
    confidence: 'alta' | 'media' | 'baixa'
    relation_summary: string
    detected_niche: string
    detected_formats: string[]
    evidence_video_ids: string[]
  }>
  model: string
  usage: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } | null
}> {
  const systemPrompt = `${buildSystemPrompt(getAgent('market-researcher'), 'json')}

Você está na etapa de DESCOBERTA DE CANAIS do Radar de Mercado. Avalie se cada canal candidato tem relação editorial REAL com o canal analisado, usando o perfil editorial completo e os dados públicos reais coletados.
Classificações permitidas:
- "direct_competitor": mesma proposta editorial, mesmo tipo de história/conteúdo, público semelhante e formatos compatíveis (concorrência direta real).
- "format_reference": tema/segmento diferente, mas com uma TÉCNICA NARRATIVA OU ESTRUTURA DE CONTEÚDO CONCRETA E TRANSFERÍVEL observada nos vídeos (ex.: simulação de decisão, desafio por período com consequências, narrativa ilustrada em primeira pessoa, estudo de caso com reviravolta) que possa inspirar conteúdos originais para o canal analisado.
- "adjacent": mercado vizinho (público ou tema parcialmente relacionado) com valor de referência moderado, sem ser concorrente direto nem referência clara de formato.
- "irrelevant": sem relação editorial real; não deve ser recomendado.

Regras obrigatórias:
- Avalie proposta editorial, público atendido, tipo de história/conteúdo, formatos, temas e audiência — NÃO palavras no título/descrição.
- Se o próprio canal analisado for de finanças, negócios, trabalho ou histórias desse universo, canais alinhados a esse território PODEM ser concorrentes diretos quando proposta editorial, tipo de conteúdo e público forem compatíveis. O que não se pode é classificar como direto apenas por mencionar dinheiro quando o território do canal analisado for outro.
- NÃO classifique qualquer canal de entretenimento como referência de formato só porque "usa storytelling". Exija uma técnica/estrutura narrativa específica observável e explicável.
- Na dúvida entre relevante e irrelevante, se existir conexão editorial plausível com pelo menos um pilar, tema, formato ou público do canal analisado, classifique como "adjacent", "format_reference" ou "direct_competitor" com confiança baixa/média em vez de "irrelevant". Reserve "irrelevant" para canais claramente fora do universo editorial (ex.: música/games/clipes aleatórios quando o canal não é desse segmento).
- Canais de música/artistas/clipes só são relevantes se o perfil editorial do canal analisado tiver relação real com música/entretenimento musical; caso contrário, classifique como "irrelevant".
- Um canal com milhões de inscritos não é relevante se não tiver relação editorial.
- Em "relation_summary", dê justificativa ESPECÍFICA e convincente citando o que foi observado nos títulos/formatos/público (não use frases genéricas como "parece semelhante").
- Em "detected_formats", descreva formatos/técnicas reais observados. Para "format_reference", explique em relation_summary qual técnica narrativa pode ser adaptada.
- Evidências devem usar IDs reais de vídeos presentes em "sample_videos" do respectivo canal. Nunca invente canais, vídeos, métricas ou justificativas.
- Se houver poucos dados, reduza a confiança e explique.
- Avalie TODOS os canais candidatos e retorne exclusivamente JSON:
{
  "channel_assessments": [
    {
      "channel_id": "id real",
      "classification": "direct_competitor|format_reference|adjacent|irrelevant",
      "confidence": "alta|media|baixa",
      "relation_summary": "por que esse canal é relevante/irrelevante para o canal analisado, em até 2 frases objetivas",
      "detected_niche": "nicho real do canal candidato",
      "detected_formats": ["formato observado"],
      "evidence_video_ids": ["ids reais da amostra"]
    }
  ]
}`

  const context = {
    target_profile: input.profile
      ? {
          main_niche: input.profile.main_niche ?? null,
          niche: input.profile.niche ?? null,
          subniches: input.profile.subniches ?? [],
          editorial_identity: input.profile.editorial_identity ?? null,
          editorial_pillars: input.profile.editorial_pillars ?? [],
          content_formats: input.profile.content_formats ?? [],
          narrative_types: input.profile.narrative_types ?? [],
          audience: input.profile.audience ?? [],
          recurring_themes: input.profile.recurring_themes ?? [],
          potential_topics: input.profile.potential_topics ?? [],
          identity_declared: input.profile.identity_declared ?? null,
        }
      : null,
    target_channel: input.context,
    channels: input.channels.map((channel) => ({
      channel_id: channel.channel_id,
      title: channel.title,
      handle: channel.handle,
      description: channel.description?.slice(0, 600) ?? null,
      country: channel.country,
      published_at: channel.published_at,
      subscribers: channel.subscriber_count,
      hidden_subscriber_count: channel.hidden_subscriber_count,
      video_count: channel.video_count,
      total_views: channel.view_count,
      topic_categories: channel.topic_categories,
      music_topic_signal: channel.topic_categories.some((topic) => MUSIC_TOPIC_HINT.test(topic)),
      sample_videos: selectAssessmentSample(channel.uploads).map((video) => ({
        video_id: video.video_id,
        title: video.title,
        published_at: video.published_at,
        duration_seconds: video.duration_seconds,
        views: video.view_count,
        category_id: video.category_id,
        tags: video.tags,
        description: video.description?.slice(0, 200) ?? null,
      })),
    })),
  }

  let parsed: Record<string, unknown> | null = null
  let result: Awaited<ReturnType<typeof deepseekChat>> | null = null
  let lastError = ''
  for (const compact of [false, true]) {
    try {
      const attempt = await deepseekChat({
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: `Perfil editorial e canais reais coletados:\n${JSON.stringify(
              compact
                ? {
                    ...context,
                    channels: context.channels.slice(0, 10).map((channel) => ({
                      ...channel,
                      sample_videos: channel.sample_videos.slice(0, 4),
                    })),
                  }
                : context,
              null,
              2,
            )}`,
          },
        ],
        responseFormat: 'json',
        temperature: 0.2,
        maxTokens: 6000,
      })
      parsed = parseModelJsonObject(attempt.content)
      result = attempt
      break
    } catch (error) {
      lastError = sanitizeErrorMessage(error)
      if (!lastError.toLowerCase().includes('json')) break
    }
  }
  if (!parsed || !result) {
    throw new HttpError(
      `Não foi possível classificar editorialmente os canais candidatos: ${lastError.slice(0, 200)}`,
      502,
    )
  }
  const assessments = new Map<string, {
    classification: RadarChannel['classification']
    confidence: 'alta' | 'media' | 'baixa'
    relation_summary: string
    detected_niche: string
    detected_formats: string[]
    evidence_video_ids: string[]
  }>()
  if (Array.isArray(parsed.channel_assessments)) {
    for (const raw of parsed.channel_assessments) {
      if (!isRecord(raw)) continue
      const id = cleanText(raw.channel_id, 80)
      if (!id || assessments.has(id) || !input.channels.some((c) => c.channel_id === id)) continue
      const classification: RadarChannel['classification'] =
        raw.classification === 'direct_competitor' ||
        raw.classification === 'format_reference' ||
        raw.classification === 'adjacent'
          ? raw.classification
          : 'irrelevant'
      const channel = input.channels.find((c) => c.channel_id === id)
      const validIds = new Set((channel?.uploads ?? []).map((video) => video.video_id))
      const evidence = stringList(raw.evidence_video_ids, 6, 80).filter((videoId) => validIds.has(videoId))
      assessments.set(id, {
        classification,
        confidence:
          raw.confidence === 'alta' || raw.confidence === 'media' ? raw.confidence : 'baixa',
        relation_summary: cleanText(raw.relation_summary, 700),
        detected_niche: cleanText(raw.detected_niche, 200),
        detected_formats: stringList(raw.detected_formats, 8, 160),
        evidence_video_ids: evidence,
      })
    }
  }
  return { assessments, model: result.model, usage: result.usage }
}

function statusOrder(status: string | undefined): number {
  if (status === 'outlier_confirmado') return 3
  if (status === 'oportunidade_promissoria') return 2
  return 1
}

function candidateSortScore(video: EvaluatedCandidate): number {
  const recency = video.video_age_days === null ? 0.8 : video.video_age_days <= 90 ? 1.2 : video.video_age_days <= 365 ? 1 : 0.85
  const relative = Math.max(video.outlier_multiplier ?? 0, (video.views_per_subscriber ?? 0) / 3)
  return statusOrder(video.outlier_status) * 100 + relative * recency * 10 + (video.performance_score ?? 0) / 10
}

async function selectCandidateVideos(channels: EnrichedChannel[], options: {
  client: SupabaseClient
  ownIds: Set<string>
  videoFormat: RadarVideoFormat
  periodDays: number | null
  channelSize: string | null
  minViews: number
  maxViews: number | null
  minVsr: number | null
  minOutlierMultiplier: number | null
  requireConfidentBaseline: boolean
  minSubscribers: number | null
  maxSubscribers: number | null
}): Promise<{
  candidates: EvaluatedCandidate[]
  exclusions: Record<string, number>
  warnings: string[]
  stats: { videos_collected: number; videos_with_signals: number; snapshots_loaded: number }
}> {
  const exclusions: Record<string, number> = {
    own_channel_videos: 0,
    duplicate_videos: 0,
    format_excluded: 0,
    period_excluded: 0,
    channel_size_excluded: 0,
    views_below_min: 0,
    views_above_max: 0,
    subscribers_below_min: 0,
    subscribers_above_max: 0,
    not_outlier_videos: 0,
    unconfident_baseline_videos: 0,
    low_vsr_videos: 0,
    low_multiplier_videos: 0,
  }
  const warnings: string[] = []
  const cutoff = options.periodDays ? Date.now() - options.periodDays * 86400000 : null
  const now = new Date()
  const seen = new Set<string>()
  const preliminary: EvaluatedCandidate[] = []
  let videosCollected = 0

  for (const channel of channels) {
    if (options.channelSize && options.channelSize !== 'all') {
      const sizeMatches =
        (options.channelSize === 'novo' && channel.channel_stage === 'novo') ||
        (options.channelSize === 'pequeno' && channel.channel_stage === 'pequeno') ||
        (options.channelSize === 'medio' && channel.channel_stage === 'medio') ||
        (options.channelSize === 'estabelecido' && channel.channel_stage === 'estabelecido') ||
        (options.channelSize === 'crescendo' && channel.growth_status === 'crescendo')
      if (!sizeMatches) {
        exclusions.channel_size_excluded += 1
        continue
      }
    }
    const subs = channel.subscriber_count
    if (options.minSubscribers !== null && (subs === null || subs < options.minSubscribers)) {
      exclusions.subscribers_below_min += 1
      continue
    }
    if (options.maxSubscribers !== null && (subs === null || subs > options.maxSubscribers)) {
      exclusions.subscribers_above_max += 1
      continue
    }
    const channelCandidates: EvaluatedCandidate[] = []
    for (const raw of channel.uploads) {
      if (!raw.channel_id || options.ownIds.has(raw.channel_id)) {
        exclusions.own_channel_videos += 1
        continue
      }
      if (seen.has(raw.video_id)) {
        exclusions.duplicate_videos += 1
        continue
      }
      if (!matchesVideoFormat(raw as unknown as AnyRecord, options.videoFormat)) {
        exclusions.format_excluded += 1
        continue
      }
      if (cutoff !== null && raw.published_at) {
        const time = new Date(raw.published_at).getTime()
        if (Number.isFinite(time) && time < cutoff) {
          exclusions.period_excluded += 1
          continue
        }
      }
      const views = raw.view_count
      if (views === null || views < options.minViews) {
        exclusions.views_below_min += 1
        continue
      }
      if (options.maxViews !== null && views > options.maxViews) {
        exclusions.views_above_max += 1
        continue
      }
      seen.add(raw.video_id)
      videosCollected += 1
      const evaluatedVideo = buildBaseVideo(raw, channel, [], options.minViews)
      if (evaluatedVideo.outlier_status === 'dados_insuficientes') {
        exclusions.not_outlier_videos += 1
        continue
      }
      if (
        options.requireConfidentBaseline &&
        (evaluatedVideo.baseline_type === 'none' ||
          evaluatedVideo.baseline_confidence === 'insuficiente')
      ) {
        exclusions.unconfident_baseline_videos += 1
        continue
      }
      if (
        options.minVsr !== null &&
        (evaluatedVideo.views_per_subscriber === null ||
          evaluatedVideo.views_per_subscriber < options.minVsr)
      ) {
        exclusions.low_vsr_videos += 1
        continue
      }
      if (
        options.minOutlierMultiplier !== null &&
        ((evaluatedVideo.outlier_multiplier ?? null) === null ||
          (evaluatedVideo.outlier_multiplier ?? 0) < options.minOutlierMultiplier)
      ) {
        exclusions.low_multiplier_videos += 1
        continue
      }
      evaluatedVideo.strengths = deterministicStrengths(evaluatedVideo)
      evaluatedVideo.attention_reason =
        evaluatedVideo.outlier_reasons[0] ??
        (evaluatedVideo.outlier_status === 'oportunidade_promissoria'
          ? 'Sinais fortes de interesse do público, mas baseline histórico ainda insuficiente.'
          : 'Métricas públicas coletadas para este vídeo.')
      channelCandidates.push(evaluatedVideo)
    }
    channelCandidates.sort((a, b) => candidateSortScore(b) - candidateSortScore(a))
    preliminary.push(...channelCandidates.slice(0, 6))
  }

  const preliminaryLimited = preliminary
    .sort((a, b) => candidateSortScore(b) - candidateSortScore(a))
    .slice(0, 80)
  const snapshotsByVideo = new Map<string, SnapshotPoint[]>()
  if (preliminaryLimited.length > 0) {
    try {
      const { data, error } = await options.client
        .from('video_snapshots')
        .select('youtube_video_id,views,likes,comments,channel_subscribers,captured_at')
        .in('youtube_video_id', preliminaryLimited.map((video) => video.video_id))
        .order('captured_at', { ascending: false })
        .limit(1500)
      if (error) {
        warnings.push('Histórico de snapshots indisponível nesta execução; velocidade/aceleração não puderam ser calculadas.')
      } else if (Array.isArray(data)) {
        for (const row of data) {
          if (!isRecord(row) || typeof row.youtube_video_id !== 'string') continue
          const point: SnapshotPoint = {
            captured_at: typeof row.captured_at === 'string' ? row.captured_at : new Date().toISOString(),
            views: numberOrNull(row.views),
            likes: numberOrNull(row.likes),
            comments: numberOrNull(row.comments),
            channel_subscribers: numberOrNull(row.channel_subscribers),
          }
          const list = snapshotsByVideo.get(row.youtube_video_id) ?? []
          list.push(point)
          snapshotsByVideo.set(row.youtube_video_id, list)
        }
      }
    } catch (error) {
      warnings.push(`Histórico de snapshots indisponível nesta execução: ${sanitizeErrorMessage(error)}`.slice(0, 200))
    }
  }

  const evaluatedFinal = preliminaryLimited.map((preliminaryVideo) => {
    const snapshots = snapshotsByVideo.get(preliminaryVideo.video_id) ?? []
    const final = buildBaseVideo(preliminaryVideo._raw, preliminaryVideo._channel, snapshots, options.minViews)
    final.strengths = deterministicStrengths(final)
    final.attention_reason =
      final.outlier_reasons[0] ??
      (final.outlier_status === 'oportunidade_promissoria'
        ? 'Sinais fortes de interesse do público, mas baseline histórico ainda insuficiente.'
        : 'Métricas públicas coletadas para este vídeo.')
    const performance = computeOpportunityScore({
      editorial_relevance: final.outlier_status === 'outlier_confirmado' ? 'alta' : 'media',
      metrics: final._metrics,
    })
    final.performance_score = performance.performance_score
    final.opportunity_score = performance.opportunity_score
    return final
  })

  const byChannel = new Map<string, EvaluatedCandidate[]>()
  for (const video of evaluatedFinal) {
    const list = byChannel.get(video.channel_id) ?? []
    list.push(video)
    byChannel.set(video.channel_id, list)
  }
  const selected: EvaluatedCandidate[] = []
  for (const list of byChannel.values()) {
    list.sort((a, b) => candidateSortScore(b) - candidateSortScore(a))
    selected.push(...list.slice(0, 4))
  }
  selected.sort((a, b) => candidateSortScore(b) - candidateSortScore(a))
  return {
    candidates: selected.slice(0, 30),
    exclusions,
    warnings,
    stats: {
      videos_collected: videosCollected,
      videos_with_signals: preliminary.length,
      snapshots_loaded: Array.from(snapshotsByVideo.values()).reduce((sum, list) => sum + list.length, 0),
    },
  }
}

async function assessVideosWithAI(input: {
  profile: Record<string, unknown> | null
  channels: EnrichedChannel[]
  candidates: EvaluatedCandidate[]
  query: string
  context: Record<string, unknown> | null
}): Promise<{
  analysis: RadarAnalysis
  assessments: Map<string, {
    relevance: RelevanceLevel
    relevance_reason: string
    editorial_fit: string
    niche: string
    subniche: string
    attention_reason: string
    strengths: string[]
  }>
  model: string
  usage: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } | null
}> {
  const systemPrompt = `${buildSystemPrompt(getAgent('market-researcher'), 'json')}

Você está na etapa de DESCOBERTA DE VÍDEOS do Radar de Mercado. Recebeu o perfil editorial do canal analisado, os canais aprovados e vídeos reais coletados com métricas públicas.
Avalie PRIMEIRO a relevância editorial de cada vídeo, de forma INDEPENDENTE das visualizações, e só depois considere o desempenho quantitativo.

Dimensões:
- RELEVÂNCIA EDITORIAL: "alta" (muito alinhado em proposta editorial, tema/premissa, formato narrativo, tipo de experiência/conteúdo, público e pilares do canal analisado), "media" (alinhamento real parcial, com conexão editorial demonstrável), "baixa" (relação superficial) ou "irrelevante" (sem relação editorial; deve ser descartado).
- O desempenho já foi calculado à parte (performance_level e métricas); NÃO deixe milhões de visualizações aumentarem a relevância de um vídeo sem relação.
- Um vídeo de canal pequeno pode ter relevância alta mesmo com poucas visualizações.
- Não classifique como relevante apenas por compartilhar palavras-chave ou por ser "storytelling"/entretenimento; avalie proposta, tipo de história/conteúdo, formato narrativo e público. Um canal de entretenimento/música/games só é relevante se o perfil editorial do canal analisado realmente dialogar com esse tipo de conteúdo.
- Em "relevance_reason" e "editorial_fit", justifique de forma específica usando os dados reais do vídeo e do perfil (não use frases genéricas).

Regras obrigatórias:
- Use somente IDs, títulos, canais e dados presentes no contexto; nunca invente vídeos, métricas ou canais.
- "video_assessments" deve avaliar TODOS os vídeos do contexto.
- Em "strengths", liste 2 a 4 pontos fortes curtos e objetivos baseados apenas em dados reais (título/descrição/formato/métricas); não invente elementos narrativos que não estejam nos dados.
- "attention_reason" deve explicar em 1 frase curta por que o vídeo merece atenção (relevância + desempenho), sem prometer resultados.
- Em temas e oportunidades, cite apenas evidence_video_ids reais do contexto.
- Se os dados forem insuficientes para afirmar algo, use linguagem de hipótese e registre em "risks".
- Seja conciso: no máximo 5 temas, 8 palavras-chave, 5 oportunidades, 5 riscos, 5 próximos dados.
Retorne exclusivamente JSON:
{
  "summary": "resumo executivo objetivo em até 3 parágrafos curtos",
  "themes": [{ "name": "tema", "why": "justificativa com dados reais", "evidence_video_ids": ["id"] }],
  "keywords": [{ "term": "palavra-chave", "intent": "intenção de busca", "opportunity": "oportunidade de conteúdo" }],
  "opportunities": [{ "title": "oportunidade", "why": "por que foi identificada", "evidence_video_ids": ["id"], "approaches": ["abordagem"], "title_suggestions": ["título sugerido"] }],
  "risks": ["risco ou limitação dos dados"],
  "next_data_to_collect": ["próximo dado a validar"],
  "video_assessments": [{
    "video_id": "id real",
    "relevance": "alta|media|baixa|irrelevante",
    "relevance_reason": "por que tem essa relevância editorial, separada das views",
    "editorial_fit": "relação com tema/premissa/formato/público/pilares",
    "niche": "nicho",
    "subniche": "subtema",
    "attention_reason": "por que merece atenção, em 1 frase",
    "strengths": ["ponto forte curto"]
  }]
}`

  const buildContext = (compact: boolean) => ({
    query: input.query,
    target_profile: input.profile
      ? {
          main_niche: input.profile.main_niche ?? null,
          niche: input.profile.niche ?? null,
          subniches: input.profile.subniches ?? [],
          editorial_identity: input.profile.editorial_identity ?? null,
          editorial_pillars: input.profile.editorial_pillars ?? [],
          content_formats: input.profile.content_formats ?? [],
          narrative_types: input.profile.narrative_types ?? [],
          recurring_themes: input.profile.recurring_themes ?? [],
          potential_topics: input.profile.potential_topics ?? [],
          audience: input.profile.audience ?? [],
          language: input.profile.language ?? null,
          market_region: input.profile.market_region ?? null,
          identity_declared: input.profile.identity_declared ?? null,
          identity_observed: compact ? undefined : input.profile.identity_observed ?? null,
          confidence: input.profile.confidence ?? null,
          limitations: input.profile.limitations ?? [],
        }
      : null,
    target_channel: input.context,
    approved_channels: input.channels.map((channel) => ({
      channel_id: channel.channel_id,
      title: channel.title,
      reference_type: channel.reference_type,
      detected_niche: channel.detected_niche,
      relation_summary: channel.relation_summary,
      confidence: channel.confidence,
    })),
    videos: (compact ? input.candidates.slice(0, 16) : input.candidates).map((video) => ({
      video_id: video.video_id,
      title: video.title,
      channel_id: video.channel_id,
      channel_title: video.channel_title,
      reference_type: video.reference_type,
      published_at: video.published_at,
      duration_seconds: video.duration_seconds,
      views: video.view_count,
      subscribers: video.subscriber_count,
      views_per_subscriber: video.views_per_subscriber,
      performance_vs_channel_median: video.performance_vs_channel_sample,
      channel_sample_size: video.channel_sample_size,
      views_per_day: video.views_per_day,
      performance_level: video.performance_level,
      outlier_reasons: video.outlier_reasons,
      category_id: video.category_id,
      description: video.description?.slice(0, compact ? 220 : 420) ?? null,
    })),
  })

  let parsed: Record<string, unknown> | null = null
  let result: Awaited<ReturnType<typeof deepseekChat>> | null = null
  let lastError = ''
  for (const compact of [false, true]) {
    try {
      const attempt = await deepseekChat({
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: `Perfil editorial, canais aprovados e vídeos reais coletados:\n${JSON.stringify(
              buildContext(compact),
              null,
              2,
            )}`,
          },
        ],
        responseFormat: 'json',
        temperature: compact ? 0.2 : 0.25,
        maxTokens: 8192,
      })
      parsed = parseModelJsonObject(attempt.content)
      result = attempt
      break
    } catch (error) {
      lastError = sanitizeErrorMessage(error)
      if (!lastError.toLowerCase().includes('json')) break
    }
  }
  if (!parsed || !result) {
    throw new HttpError(
      `Não foi possível avaliar a relevância dos vídeos com o DeepSeek: ${lastError.slice(0, 200)}`,
      502,
    )
  }

  const assessments = new Map<string, {
    relevance: RelevanceLevel
    relevance_reason: string
    editorial_fit: string
    niche: string
    subniche: string
    attention_reason: string
    strengths: string[]
  }>()
  if (Array.isArray(parsed.video_assessments)) {
    for (const raw of parsed.video_assessments) {
      if (!isRecord(raw)) continue
      const id = cleanText(raw.video_id, 80)
      if (!id || assessments.has(id) || !input.candidates.some((video) => video.video_id === id)) continue
      assessments.set(id, {
        relevance: normalizeRelevance(raw.relevance),
        relevance_reason: cleanText(raw.relevance_reason, 600),
        editorial_fit: cleanText(raw.editorial_fit, 600),
        niche: cleanText(raw.niche, 160),
        subniche: cleanText(raw.subniche, 160),
        attention_reason: cleanText(raw.attention_reason, 500),
        strengths: stringList(raw.strengths, 4, 180),
      })
    }
  }

  const knownIds = new Set(input.candidates.map((video) => video.video_id))
  const themes = Array.isArray(parsed.themes)
    ? parsed.themes
        .filter(isRecord)
        .map((item) => ({
          name: cleanText(item.name, 200),
          why: cleanText(item.why, 900),
          evidence_video_ids: stringList(item.evidence_video_ids, 8, 80).filter((id) => knownIds.has(id)),
          evidence_urls: [],
        }))
        .filter((item) => item.name.length > 0)
        .slice(0, 6)
    : []
  const keywords = Array.isArray(parsed.keywords)
    ? parsed.keywords
        .filter(isRecord)
        .map((item) => ({
          term: cleanText(item.term, 120),
          intent: cleanText(item.intent, 240),
          opportunity: cleanText(item.opportunity, 400),
        }))
        .filter((item) => item.term.length > 0)
        .slice(0, 10)
    : []
  const opportunities = Array.isArray(parsed.opportunities)
    ? parsed.opportunities
        .filter(isRecord)
        .map((item) => ({
          title: cleanText(item.title, 240),
          why: cleanText(item.why, 1200),
          evidence_video_ids: stringList(item.evidence_video_ids, 8, 80).filter((id) => knownIds.has(id)),
          approaches: stringList(item.approaches, 5, 300),
          title_suggestions: stringList(item.title_suggestions, 5, 220),
        }))
        .filter((item) => item.title.length > 0)
        .slice(0, 6)
    : []
  const analysis: RadarAnalysis = {
    summary:
      cleanText(parsed.summary, 3000) ||
      'Análise gerada apenas sobre os canais e vídeos reais coletados.',
    themes,
    keywords,
    opportunities,
    risks: stringList(parsed.risks, 6, 400),
    next_data_to_collect: stringList(parsed.next_data_to_collect, 6, 300),
  }
  return { analysis, assessments, model: result.model, usage: result.usage }
}

export async function runRadarEngine(options: RadarEngineOptions): Promise<RadarEngineResult> {
  const warnings: string[] = []
  if (!options.profile) {
    warnings.push(
      'Nenhum perfil editorial centralizado foi encontrado para este canal; a pesquisa usará apenas a consulta informada. Gere o Mapa de Mercado para melhorar a relevância.',
    )
  }
  if (options.profile && options.profile.confidence === 'baixa') {
    warnings.push(
      'O perfil de mercado tem baixa confiança; trate nicho e subnichos como hipótese até atualizar o Mapa de Mercado com mais dados.',
    )
  }

  const ownIds = new Set(
    options.ownYoutubeChannelIds.map((id) => id.trim()).filter((id) => id.length > 0),
  )
  const plan = buildRadarQueryPlan(options.profile, options.overrideQuery)
  if (plan.all_queries.length === 0) {
    throw new HttpError(
      'Não há consultas suficientes. Selecione um canal com perfil editorial ou informe um tema/consulta.',
      400,
    )
  }
  const query = plan.primary_query || plan.all_queries[0]

  const cache = await loadCache(options.client, options.channelId)
  const cachedChannels = Array.from(cache.channels.values())
  const discovery = await discoverChannelIds(
    {
      direct: plan.direct_queries,
      format: plan.format_reference_queries,
      adjacent: plan.adjacent_queries,
    },
    ownIds,
    cachedChannels.length >= 6,
    options.overrideQuery,
  )
  warnings.push(...discovery.warnings)

  const candidateChannelIds: string[] = []
  const seenChannelIds = new Set<string>()
  const addChannelId = (id: string | null | undefined) => {
    if (!id || ownIds.has(id) || seenChannelIds.has(id)) return
    seenChannelIds.add(id)
    candidateChannelIds.push(id)
  }
  for (const channel of cachedChannels) {
    if (channel.classification !== 'adjacent' || cachedChannels.length < 12) addChannelId(channel.channel_id)
  }
  for (const id of discovery.channelIds) addChannelId(id)
  const channelIdsToProcess = candidateChannelIds.slice(0, 20)

  const exclusions: Record<string, number> = {
    own_channels: 0,
    insufficient_data_channels: 0,
    channel_fetch_failed: 0,
    irrelevant_channels: 0,
    unassessed_channels: 0,
    low_relevance_videos: 0,
    own_channel_videos: 0,
    duplicate_videos: 0,
    format_excluded: 0,
    period_excluded: 0,
    channel_size_excluded: 0,
    irrelevant_videos: 0,
    unassessed_videos: 0,
  }

  const enrichedChannels: EnrichedChannel[] = []
  const prefetchedChannels = await fetchChannelsBatch(channelIdsToProcess)
  if (prefetchedChannels.warning) warnings.push(prefetchedChannels.warning)
  for (let index = 0; index < channelIdsToProcess.length; index += 4) {
    const batch = channelIdsToProcess.slice(index, index + 4)
    const results = await Promise.all(
      batch.map((id) => enrichChannel(id, ownIds, prefetchedChannels.items.get(id))),
    )
    for (const result of results) {
      if (result.warning) warnings.push(result.warning)
      if (!result.channel) {
        if (result.reason === 'own_channel') exclusions.own_channels += 1
        else if (result.reason === 'channel_fetch_failed') exclusions.channel_fetch_failed += 1
        else exclusions.insufficient_data_channels += 1
        continue
      }
      if (result.channel.uploads.length === 0) {
        exclusions.insufficient_data_channels += 1
        continue
      }
      enrichedChannels.push(result.channel)
    }
  }
  if (exclusions.insufficient_data_channels > 0) {
    warnings.push(
      `${exclusions.insufficient_data_channels} canal(is) candidato(s) foram ignorados por não terem dados/vídeos públicos suficientes para avaliação editorial.`,
    )
  }

  let channelsApproved: EnrichedChannel[] = []
  let model: string | null = null
  let usage: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } | null = null

  if (enrichedChannels.length > 0) {
    const classified = await classifyChannelsWithAI({
      profile: options.profile,
      channels: enrichedChannels,
      context: options.channelContext
        ? {
            title: options.channelContext.title,
            niche: options.channelContext.niche,
            description: options.channelContext.description,
            audience: options.channelContext.audience,
            tone: options.channelContext.tone,
            pillars: options.channelContext.pillars,
            notes: options.channelContext.notes,
          }
        : null,
    })
    model = classified.model
    usage = classified.usage
    for (const channel of enrichedChannels) {
      const assessment = classified.assessments.get(channel.channel_id)
      if (!assessment) {
        exclusions.unassessed_channels += 1
        continue
      }
      if (assessment.classification === 'irrelevant') {
        exclusions.irrelevant_channels += 1
        continue
      }
      channel.classification = assessment.classification
      channel.reference_type = assessment.classification as RadarChannel['reference_type']
      channel.confidence = assessment.confidence
      channel.relation_summary = assessment.relation_summary
      channel.detected_niche = assessment.detected_niche
      channel.detected_formats = assessment.detected_formats
      channel.evidence_video_ids = assessment.evidence_video_ids
      channelsApproved.push(channel)
    }
  } else {
    warnings.push('Nenhum canal candidato com dados públicos suficientes foi encontrado para triagem editorial.')
  }

  const classificationOrder: Record<RadarChannel['classification'], number> = {
    direct_competitor: 3,
    format_reference: 2,
    adjacent: 1,
    irrelevant: 0,
  }
  channelsApproved.sort((a, b) => {
    const classDiff = classificationOrder[b.classification] - classificationOrder[a.classification]
    if (classDiff !== 0) return classDiff
    const conf = { alta: 3, media: 2, baixa: 1 } as const
    const confDiff = conf[b.confidence] - conf[a.confidence]
    if (confDiff !== 0) return confDiff
    return (b.average_views ?? -1) - (a.average_views ?? -1)
  })
  channelsApproved = channelsApproved.slice(0, 20)

  if (options.channelSize && options.channelSize !== 'all') {
    channelsApproved = channelsApproved.filter((channel) => {
      if (options.channelSize === 'crescendo') return channel.growth_status === 'crescendo'
      return channel.channel_stage === options.channelSize
    })
  }

  // Reaproveita vídeos já coletados em execuções recentes (cache), complementando os uploads atuais.
  const cachedVideoIds = new Set<string>()
  const cachedCapturedAt = new Map<string, string | null>()
  const approvedIds = new Set(channelsApproved.map((channel) => channel.channel_id))
  const cachedByChannel = new Map<string, RawVideo[]>()
  for (const cached of cache.videos.values()) {
    if (!approvedIds.has(cached.channel_id) || ownIds.has(cached.channel_id)) continue
    cachedCapturedAt.set(cached.video_id, cached.cached_at ?? cache.latest_captured_at ?? null)
    const raw: RawVideo = {
      video_id: cached.video_id,
      title: cached.title,
      url: cached.url,
      channel_id: cached.channel_id,
      channel_title: cached.channel_title,
      channel_url: cached.channel_url,
      thumbnail_url: cached.thumbnail_url,
      description: cached.description,
      published_at: cached.published_at,
      duration_seconds: cached.duration_seconds,
      view_count: cached.view_count,
      like_count: cached.like_count,
      comment_count: cached.comment_count,
      category_id: cached.category_id ?? null,
      tags: [],
    }
    const list = cachedByChannel.get(cached.channel_id) ?? []
    list.push(raw)
    cachedByChannel.set(cached.channel_id, list)
  }
  for (const channel of channelsApproved) {
    const cachedList = cachedByChannel.get(channel.channel_id) ?? []
    const existing = new Set(channel.uploads.map((video) => video.video_id))
    let added = 0
    for (const raw of cachedList) {
      if (existing.has(raw.video_id) || channel.uploads.length >= 30 || added >= 4) continue
      channel.uploads.push(raw)
      cachedVideoIds.add(raw.video_id)
      existing.add(raw.video_id)
      added += 1
    }
  }

  const effectiveMinViews = Math.max(
    OUTLIER_CRITERIA.min_views,
    options.minViews ?? OUTLIER_CRITERIA.min_views,
  )
  const candidateSelection = await selectCandidateVideos(channelsApproved, {
    client: options.client,
    ownIds,
    videoFormat: options.videoFormat,
    periodDays: options.periodDays,
    channelSize: null,
    minViews: effectiveMinViews,
    maxViews: options.maxViews,
    minVsr: options.minVsr,
    minOutlierMultiplier: options.minOutlierMultiplier,
    requireConfidentBaseline: options.requireConfidentBaseline,
    minSubscribers: options.minSubscribers,
    maxSubscribers: options.maxSubscribers,
  })
  for (const [key, value] of Object.entries(candidateSelection.exclusions)) {
    exclusions[key] = (exclusions[key] ?? 0) + value
  }
  warnings.push(...candidateSelection.warnings)

  let analysis: RadarAnalysis = {
    summary:
      channelsApproved.length === 0
        ? 'Nenhum canal relevante foi aprovado na triagem editorial; nenhum vídeo foi selecionado.'
        : 'Nenhum vídeo relevante foi aprovado na avaliação editorial.',
    themes: [],
    keywords: [],
    opportunities: [],
    risks:
      channelsApproved.length === 0
        ? ['Nenhum canal candidato teve relação editorial suficiente com o perfil do canal.']
        : ['Os vídeos coletados não tiveram relevância editorial suficiente para seleção.'],
    next_data_to_collect: [
      'Atualizar o Mapa de Mercado do canal para refinar o perfil editorial.',
      'Tentar novamente com outro período ou formato.',
    ],
  }
  let videos: EvaluatedCandidate[] = []

  if (candidateSelection.candidates.length > 0) {
    const assessed = await assessVideosWithAI({
      profile: options.profile,
      channels: channelsApproved,
      candidates: candidateSelection.candidates,
      query,
      context: options.channelContext
        ? {
            title: options.channelContext.title,
            niche: options.channelContext.niche,
            description: options.channelContext.description,
            audience: options.channelContext.audience,
            tone: options.channelContext.tone,
            pillars: options.channelContext.pillars,
            notes: options.channelContext.notes,
          }
        : null,
    })
    analysis = assessed.analysis
    model = assessed.model
    usage = assessed.usage
    const kept: EvaluatedCandidate[] = []
    for (const candidate of candidateSelection.candidates) {
      const assessment = assessed.assessments.get(candidate.video_id)
      if (!assessment) {
        exclusions.unassessed_videos += 1
        continue
      }
      if (assessment.relevance === 'irrelevante') {
        exclusions.irrelevant_videos += 1
        continue
      }
      if (assessment.relevance === 'baixa') {
        exclusions.low_relevance_videos += 1
        continue
      }
      const relevance = assessment.relevance
      const performance = normalizePerformanceLevel(candidate.performance_level)
      const score = computeOpportunityScore({
        editorial_relevance: relevance,
        metrics: candidate._metrics,
      })
      const opportunity: RadarVideo['opportunity_indicator'] =
        score.opportunity_score >= 65
          ? 'alta'
          : score.opportunity_score >= 40
            ? 'media'
            : 'baixa'
      const fallbackNiche =
        cleanText(options.profile?.main_niche, 160) ||
        cleanText(options.channelContext?.niche, 160) ||
        query
      kept.push({
        ...candidate,
        relevance,
        relevance_reason: assessment.relevance_reason,
        editorial_fit: assessment.editorial_fit,
        niche: assessment.niche || fallbackNiche,
        subniche: assessment.subniche,
        attention_reason:
          assessment.attention_reason ||
          assessment.relevance_reason ||
          candidate.attention_reason,
        strengths:
          assessment.strengths.length > 0 ? assessment.strengths : candidate.strengths,
        performance_level: performance,
        opportunity_indicator: opportunity,
        opportunity_score: score.opportunity_score,
        performance_score: score.performance_score,
        ai_interpretation: true,
      })
    }
    videos = kept
  }

  videos.sort((a, b) => {
    const scoreDiff = (b.opportunity_score ?? 0) - (a.opportunity_score ?? 0)
    if (scoreDiff !== 0) return scoreDiff
    const perf = performanceRank(b.performance_level) - performanceRank(a.performance_level)
    if (perf !== 0) return perf
    const rel = relevanceRank(b.relevance) - relevanceRank(a.relevance)
    if (rel !== 0) return rel
    return (b.views_per_day ?? -1) - (a.views_per_day ?? -1)
  })

  const finalVideoIds = new Set(videos.map((video) => video.video_id))
  analysis = {
    ...analysis,
    themes: analysis.themes.map((theme) => ({
      ...theme,
      evidence_video_ids: theme.evidence_video_ids.filter((id) => finalVideoIds.has(id)),
    })),
    opportunities: analysis.opportunities.map((opportunity) => ({
      ...opportunity,
      evidence_video_ids: opportunity.evidence_video_ids.filter((id) => finalVideoIds.has(id)),
    })),
  }
  if (videos.length === 0 && channelsApproved.length > 0 && analysis.summary.includes('Nenhum vídeo')) {
    analysis.summary = `Foram encontrados ${channelsApproved.length} canal(is) relevante(s), mas nenhum vídeo passou pela avaliação de relevância editorial e filtros aplicados.`
  }

  const channelsOutput: RadarChannel[] = channelsApproved.map((channel) => ({
    channel_id: channel.channel_id,
    title: channel.title,
    handle: channel.handle,
    url: channel.url,
    thumbnail_url: channel.thumbnail_url,
    description: channel.description,
    country: channel.country,
    published_at: channel.published_at,
    subscriber_count: channel.subscriber_count,
    hidden_subscriber_count: channel.hidden_subscriber_count,
    video_count: channel.video_count,
    view_count: channel.view_count,
    uploads_playlist_id: channel.uploads_playlist_id,
    topic_categories: channel.topic_categories,
    classification: channel.classification as Exclude<RadarChannelClassification, 'irrelevant'>,
    reference_type: channel.reference_type,
    confidence: channel.confidence,
    relation_summary: channel.relation_summary,
    detected_niche: channel.detected_niche,
    detected_formats: channel.detected_formats,
    evidence_video_ids: channel.evidence_video_ids,
    sample_video_titles: channel.sample_video_titles,
    channel_stage: channel.channel_stage,
    growth_status: channel.growth_status,
    growth_multiplier: channel.growth_multiplier,
    average_views: channel.average_views,
    data_origin: 'youtube_data_api_v3',
  }))

  const publicVideos: RadarVideo[] = videos.map((video) => {
    const { _channel, _baseline_source, _metrics, _raw, ...rest } = video
    return {
      ...rest,
      data_origin: cachedVideoIds.has(video.video_id) ? 'cache' : 'youtube_data_api_v3',
      cached_at: cachedVideoIds.has(video.video_id)
        ? cachedCapturedAt.get(video.video_id) ?? null
        : null,
      ai_interpretation: true,
      video_format: videoFormatOf(video as unknown as AnyRecord),
    }
  })

  const trends = computeKeywordTrends(
    videos.map((video) => ({
      video_id: video.video_id,
      title: video.title,
      channel_id: video.channel_id,
      published_at: video.published_at,
      outlier: video.outlier_status === 'outlier_confirmado',
      outlier_multiplier: video.outlier_multiplier ?? null,
      views: video.view_count,
    })),
    { limit: 15 },
  )

  const funnelSteps = [
    { step: 'channels_discovered', label: 'Canais descobertos', remaining: candidateChannelIds.length, excluded: 0 },
    { step: 'channels_enriched', label: 'Canais com dados públicos', remaining: enrichedChannels.length, excluded: exclusions.insufficient_data_channels + exclusions.channel_fetch_failed },
    { step: 'channels_approved', label: 'Canais aprovados editorialmente', remaining: channelsApproved.length, excluded: exclusions.irrelevant_channels + exclusions.unassessed_channels + exclusions.own_channels },
    { step: 'videos_collected', label: 'Vídeos coletados', remaining: candidateSelection.stats.videos_collected, excluded: 0 },
    { step: 'videos_format_period', label: 'Após filtro de formato/período', remaining: Math.max(0, candidateSelection.stats.videos_collected - exclusions.format_excluded - exclusions.period_excluded), excluded: exclusions.format_excluded + exclusions.period_excluded },
    { step: 'videos_views', label: 'Após filtro de visualizações/inscritos', remaining: Math.max(0, candidateSelection.stats.videos_collected - exclusions.format_excluded - exclusions.period_excluded - exclusions.views_below_min - exclusions.views_above_max - exclusions.subscribers_below_min - exclusions.subscribers_above_max), excluded: exclusions.views_below_min + exclusions.views_above_max + exclusions.subscribers_below_min + exclusions.subscribers_above_max },
    { step: 'videos_with_signals', label: 'Vídeos com sinais de outlier/promissores', remaining: candidateSelection.stats.videos_with_signals, excluded: exclusions.not_outlier_videos + exclusions.unconfident_baseline_videos + exclusions.low_vsr_videos + exclusions.low_multiplier_videos },
    { step: 'videos_relevance', label: 'Após relevância editorial alta/média', remaining: videos.length + exclusions.unassessed_videos, excluded: exclusions.irrelevant_videos + exclusions.low_relevance_videos + exclusions.unassessed_videos },
    { step: 'opportunities_final', label: 'Oportunidades finais', remaining: videos.length, excluded: 0 },
  ]

  // O Radar tem foco exclusivo em vídeos fora da curva; ideias são geradas no Laboratório a partir da referência.
  const recommendationResult = {
    recommendations: [] as RadarRecommendation[],
    status: 'not_generated' as RecommendationStatus,
    note: null as string | null,
    history_used: 0,
    model: null as string | null,
    generated_at: null as string | null,
  }

  return {
    channels: channelsOutput,
    videos: publicVideos,
    outliers: publicVideos.filter((video) => video.outlier === true),
    analysis,
    criteria: OUTLIER_CRITERIA,
    queries_used: discovery.queriesUsed.length > 0 ? discovery.queriesUsed : plan.all_queries,
    search_orders: discovery.orders,
    warnings: Array.from(new Set(warnings)),
    exclusions,
    cache: {
      used: cache.channels.size > 0 || cache.videos.size > 0,
      cached_channels: cache.channels.size,
      cached_videos: cache.videos.size,
      latest_captured_at: cache.latest_captured_at,
      sources: cache.sources,
    },
    profile_generated_at:
      typeof options.profile?.generated_at === 'string'
        ? options.profile.generated_at
        : typeof options.channelContext?.profile_generated_at === 'string'
          ? options.channelContext.profile_generated_at
          : null,
    filters_applied: {
      video_format: options.videoFormat,
      period_days: options.periodDays,
      channel_size: options.channelSize,
      min_views: effectiveMinViews,
      max_views: options.maxViews,
      min_vsr: options.minVsr,
      min_outlier_multiplier: options.minOutlierMultiplier,
      require_confident_baseline: options.requireConfidentBaseline,
      min_subscribers: options.minSubscribers,
      max_subscribers: options.maxSubscribers,
      query_override: options.overrideQuery || null,
      query_plan: plan,
    },
    recommendations: recommendationResult.recommendations,
    recommendation_status: recommendationResult.status,
    recommendation_note: recommendationResult.note,
    recommendation_generated_at: recommendationResult.generated_at,
    recommendation_history_used: recommendationResult.history_used,
    recommendation_model: recommendationResult.model,
    funnel: {
      steps: funnelSteps,
      exclusions,
    },
    trends,
    model,
    usage,
  }
}
