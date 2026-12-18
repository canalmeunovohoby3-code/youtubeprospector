import { buildSystemPrompt, getAgent } from './agents.ts'
import { MAX_SEARCH_QUERY_LENGTH, shortenSearchQuery } from './channelIntelligence.ts'
import { deepseekChat } from './deepseek.ts'
import { firecrawlRequest } from './firecrawl.ts'
import { HttpError, sanitizeErrorMessage } from './http.ts'
import { youtubeApi } from './youtube.ts'

export const RADAR_KINDS = [
  'niche_scan',
  'keyword_scan',
  'outlier_scan',
  'opportunity_scan',
] as const

export type RadarKind = (typeof RADAR_KINDS)[number]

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

export const OUTLIER_CRITERIA: RadarCriteria = {
  min_views: 5000,
  min_views_per_subscriber: 3,
  min_multiplier_vs_channel_sample: 2,
  small_channel_max_subscribers: 100000,
  channel_sample_min_videos: 2,
  recent_video_days: 30,
  recent_min_views_per_day: 500,
  small_channel_tier_max: 10000,
  medium_channel_tier_max: 100000,
  description:
    'Um vídeo é classificado como fora da curva quando possui ao menos 5.000 visualizações e atende a pelo menos um critério transparente: (a) visualizações/inscritos ≥ 3 usando os inscritos públicos do canal; (b) ≥ 2× a mediana de visualizações dos uploads recentes do próprio canal (quando o canal tem pelo menos 2 vídeos analisados); ou (c) vídeo recente (≤ 30 dias) com ≥ 500 visualizações/dia e desempenho relativo acima do padrão (≥ 1,5× a mediana do canal ou ≥ 2× inscritos). Canais são classificados em novo, pequeno (≤ 10 mil inscritos), médio (≤ 100 mil) ou estabelecido; crescimento compara a mediana dos 3 uploads mais recentes com os anteriores do mesmo canal. Métricas ocultas ou indisponíveis não são estimadas.',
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
  channel_stage: 'novo' | 'pequeno' | 'medio' | 'estabelecido' | 'indefinido'
  growth_status: 'crescendo' | 'estavel' | 'indisponivel'
  growth_multiplier: number | null
  video_age_days: number | null
  views_per_day: number | null
  opportunity_indicator: 'alta' | 'media' | 'baixa'
  niche: string
  subniche: string
  strengths: string[]
  attention_reason: string
  outlier: boolean
  outlier_reasons: string[]
  is_small_channel: boolean
  source: 'youtube_data_api_v3'
  category_id?: string | null
  video_format?: 'long' | 'short' | 'unknown'
  relevance?: 'alta' | 'media' | 'baixa'
  relevance_reason?: string
  editorial_fit?: string
  reference_type?: RadarChannelClassification
  outlier_status?: 'outlier_confirmado' | 'oportunidade_promissoria' | 'dados_insuficientes'
  outlier_band?: string
  outlier_multiplier?: number | null
  baseline_median_views?: number | null
  baseline_sample_size?: number
  baseline_confidence?: 'alta' | 'media' | 'insuficiente'
  baseline_type?: 'rolling' | 'period' | 'none'
  outlier_age_adjusted?: number | null
  maturity_index?: number | null
  projected_30d_views?: number | null
  vph_24h?: number | null
  vph_48h?: number | null
  views_gained_24h?: number | null
  acceleration?: number | null
  snapshots_count?: number
  last_snapshot_at?: string | null
  opportunity_score?: number
  performance_score?: number
  performance_level?:
    | 'excepcional'
    | 'acima_do_habitual'
    | 'dentro_do_padrao'
    | 'abaixo_do_habitual'
    | 'dados_insuficientes'
  data_origin?: 'youtube_data_api_v3' | 'cache'
  cached_at?: string | null
  ai_interpretation?: boolean
}

export type RadarChannelClassification =
  | 'direct_competitor'
  | 'format_reference'
  | 'adjacent'
  | 'irrelevant'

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
  classification: RadarChannelClassification
  reference_type: RadarChannelClassification
  confidence: 'alta' | 'media' | 'baixa'
  relation_summary: string
  detected_niche: string
  detected_formats: string[]
  evidence_video_ids: string[]
  sample_video_titles: string[]
  channel_stage: RadarVideo['channel_stage']
  growth_status: RadarVideo['growth_status']
  growth_multiplier: number | null
  average_views: number | null
  data_origin: 'youtube_data_api_v3'
}

export type RadarWebSource = {
  title: string | null
  url: string
  description: string | null
  source: 'firecrawl'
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

type YouTubeSearchResponse = {
  items?: Array<{
    id?: { videoId?: string; channelId?: string }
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
  id: string
  snippet?: {
    title?: string
    description?: string
    channelId?: string
    channelTitle?: string
    publishedAt?: string
    categoryId?: string
    tags?: string[]
    thumbnails?: {
      high?: { url?: string }
      medium?: { url?: string }
      default?: { url?: string }
    }
  }
  statistics?: {
    viewCount?: string
    likeCount?: string
    commentCount?: string
  }
  contentDetails?: { duration?: string }
}

type YouTubeVideoListResponse = {
  items?: YouTubeVideoItem[]
}

type YouTubeChannelItem = {
  id: string
  snippet?: {
    title?: string
    customUrl?: string
    publishedAt?: string
    description?: string
  }
  statistics?: {
    hiddenSubscriberCount?: boolean
    subscriberCount?: string
    videoCount?: string
    viewCount?: string
  }
  contentDetails?: { relatedPlaylists?: { uploads?: string } }
}

type YouTubeChannelListResponse = {
  items?: YouTubeChannelItem[]
}

type ChannelInfo = {
  title: string | null
  url: string | null
  subscriber_count: number | null
  hidden_subscriber_count: boolean
  video_count: number | null
  published_at: string | null
  uploads_playlist_id: string | null
}

type ChannelBaselineVideo = {
  video_id: string
  views: number | null
  published_at: string | null
}

type ChannelBaselineInfo = {
  source: 'channel_uploads'
  videos: ChannelBaselineVideo[]
  growth_status: 'crescendo' | 'estavel' | 'indisponivel'
  growth_multiplier: number | null
  channel_age_days: number | null
  channel_video_count: number | null
  channel_stage: RadarVideo['channel_stage']
}

type YouTubePlaylistItemsResponse = {
  items?: Array<{
    contentDetails?: { videoId?: string; videoPublishedAt?: string }
    snippet?: { resourceId?: { videoId?: string }; publishedAt?: string }
  }>
}

function parseNumberOrNull(value: unknown): number | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function parseDurationSeconds(value: unknown): number | null {
  if (typeof value !== 'string') return null
  const match = value.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/)
  if (!match) return null
  const days = Number(match[1] ?? 0)
  const hours = Number(match[2] ?? 0)
  const minutes = Number(match[3] ?? 0)
  const seconds = Number(match[4] ?? 0)
  const total = days * 86400 + hours * 3600 + minutes * 60 + seconds
  return Number.isFinite(total) ? total : null
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle]
}

function computeChannelAgeDays(publishedAt: string | null): number | null {
  if (!publishedAt) return null
  const time = new Date(publishedAt).getTime()
  if (!Number.isFinite(time)) return null
  return Math.max(0, Math.round((Date.now() - time) / 86400000))
}

function computeVideoAgeDays(publishedAt: string | null): number | null {
  return computeChannelAgeDays(publishedAt)
}

function classifyChannelStage(input: {
  subscribers: number | null
  channel_age_days: number | null
  video_count: number | null
}): RadarVideo['channel_stage'] {
  if (
    (input.channel_age_days !== null && input.channel_age_days <= 180) ||
    (input.video_count !== null && input.video_count <= 5)
  ) {
    return 'novo'
  }
  if (input.subscribers !== null) {
    if (input.subscribers <= OUTLIER_CRITERIA.small_channel_tier_max) return 'pequeno'
    if (input.subscribers <= OUTLIER_CRITERIA.medium_channel_tier_max) return 'medio'
    return 'estabelecido'
  }
  return 'indefinido'
}

function computeGrowthSignal(
  videos: ChannelBaselineVideo[],
): { status: RadarVideo['growth_status']; multiplier: number | null } {
  const withDates = videos
    .filter((video) => video.published_at && typeof video.views === 'number')
    .sort(
      (a, b) =>
        new Date(b.published_at as string).getTime() - new Date(a.published_at as string).getTime(),
    )
  if (withDates.length < 6) return { status: 'indisponivel', multiplier: null }
  const recent = withDates.slice(0, 3).map((video) => video.views as number)
  const older = withDates.slice(3).map((video) => video.views as number)
  const recentMedian = median(recent)
  const olderMedian = median(older)
  if (!(olderMedian > 0)) return { status: 'indisponivel', multiplier: null }
  const multiplier = round2(recentMedian / olderMedian)
  return { status: multiplier >= 1.5 ? 'crescendo' : 'estavel', multiplier }
}

function deterministicStrengths(video: {
  views_per_subscriber: number | null
  performance_vs_channel_sample: number | null
  views_per_day: number | null
  outlier_reasons: string[]
  is_small_channel: boolean
  channel_stage: RadarVideo['channel_stage']
  growth_status: RadarVideo['growth_status']
  subscriber_count: number | null
}): string[] {
  const strengths: string[] = []
  if (video.outlier_reasons.length > 0) strengths.push('Desempenho muito acima do padrão do próprio canal')
  if (video.views_per_subscriber !== null && video.views_per_subscriber >= 3) {
    strengths.push(`${video.views_per_subscriber.toLocaleString('pt-BR')}× visualizações por inscrito`)
  }
  if (video.performance_vs_channel_sample !== null && video.performance_vs_channel_sample >= 2) {
    strengths.push(`${video.performance_vs_channel_sample.toLocaleString('pt-BR')}× a mediana do canal`)
  }
  if (video.is_small_channel || video.channel_stage === 'novo' || video.channel_stage === 'pequeno') {
    strengths.push('Resultado expressivo em canal novo/pequeno')
  }
  if (video.growth_status === 'crescendo') strengths.push('Canal com sinal recente de crescimento')
  if (video.views_per_day !== null && video.views_per_day >= 500) {
    strengths.push(`${Math.round(video.views_per_day).toLocaleString('pt-BR')} visualizações por dia`)
  }
  if (strengths.length === 0) {
    strengths.push('Métricas públicas coletadas; ainda sem sinal forte de outlier')
  }
  return Array.from(new Set(strengths)).slice(0, 4)
}

export async function collectYouTubeData(
  query: string,
  kind: RadarKind,
  options?: { profileQueries?: string[] },
): Promise<{
  videos: RadarVideo[]
  criteria: RadarCriteria
  search_orders: string[]
  warnings: string[]
  queries_used: string[]
}> {
  const extraQueries = (options?.profileQueries ?? [])
    .map((item) => item.trim())
    .filter((item) => item.length >= 2 && item.toLowerCase() !== query.toLowerCase())
    .filter((item, index, all) => all.indexOf(item) === index)
    .slice(0, kind === 'outlier_scan' ? 3 : 2)
  const queriesUsed = [query, ...extraQueries]
  const searches: Array<{
    query: string
    order: 'relevance' | 'viewCount'
    maxResults: number
  }> = []
  if (kind === 'outlier_scan') {
    searches.push(
      { query, order: 'viewCount', maxResults: 15 },
      { query, order: 'relevance', maxResults: 15 },
    )
  } else {
    searches.push({ query, order: 'relevance', maxResults: 20 })
  }
  for (const extra of extraQueries) {
    searches.push({ query: extra, order: 'relevance', maxResults: 12 })
  }

  const videoIds: string[] = []
  const seenIds = new Set<string>()
  const searchWarnings: string[] = []
  for (const search of searches) {
    try {
      const response = await youtubeApi<YouTubeSearchResponse>('search', {
        part: 'snippet',
        type: 'video',
        q: search.query,
        maxResults: String(search.maxResults),
        order: search.order,
      })
      for (const item of response.items ?? []) {
        const videoId = item.id?.videoId
        if (typeof videoId === 'string' && videoId && !seenIds.has(videoId)) {
          seenIds.add(videoId)
          videoIds.push(videoId)
        }
      }
    } catch (error) {
      searchWarnings.push(
        `Busca "${search.query}" falhou: ${sanitizeErrorMessage(error)}`.slice(0, 260),
      )
    }
  }

  if (videoIds.length === 0) {
    return {
      videos: [],
      criteria: OUTLIER_CRITERIA,
      search_orders: searches.map((search) => search.order),
      warnings: searchWarnings,
      queries_used: queriesUsed,
    }
  }

  const videosResponse = await youtubeApi<YouTubeVideoListResponse>('videos', {
    part: 'snippet,statistics,contentDetails',
    id: videoIds.join(','),
    maxResults: String(videoIds.length),
  })
  const items = videosResponse.items ?? []
  const warnings: string[] = [...searchWarnings]

  const channelIds = Array.from(
    new Set(
      items
        .map((item) => item.snippet?.channelId)
        .filter((id): id is string => typeof id === 'string' && id.length > 0),
    ),
  )
  const channelById = new Map<string, ChannelInfo>()
  if (channelIds.length > 0) {
    try {
      const channelsResponse = await youtubeApi<YouTubeChannelListResponse>('channels', {
        part: 'snippet,statistics,contentDetails',
        id: channelIds.slice(0, 50).join(','),
        maxResults: String(Math.min(50, channelIds.length)),
      })
      for (const channel of channelsResponse.items ?? []) {
        const hidden = Boolean(channel.statistics?.hiddenSubscriberCount)
        const rawCustomUrl =
          typeof channel.snippet?.customUrl === 'string' && channel.snippet.customUrl.trim()
            ? channel.snippet.customUrl.trim()
            : null
        const url = rawCustomUrl
          ? `https://www.youtube.com/${rawCustomUrl.startsWith('@') ? rawCustomUrl : `@${rawCustomUrl}`}`
          : `https://www.youtube.com/channel/${channel.id}`
        channelById.set(channel.id, {
          title: typeof channel.snippet?.title === 'string' ? channel.snippet.title : null,
          url,
          subscriber_count: hidden ? null : parseNumberOrNull(channel.statistics?.subscriberCount),
          hidden_subscriber_count: hidden,
          video_count: parseNumberOrNull(channel.statistics?.videoCount),
          published_at:
            typeof channel.snippet?.publishedAt === 'string' ? channel.snippet.publishedAt : null,
          uploads_playlist_id: channel.contentDetails?.relatedPlaylists?.uploads ?? null,
        })
      }
    } catch (error) {
      warnings.push(
        `Não foi possível obter dados dos canais (comparações por inscritos indisponíveis): ${sanitizeErrorMessage(error)}`.slice(
          0,
          300,
        ),
      )
    }
  }

  // Baseline real por canal: uploads recentes de cada canal presente nos resultados
  const baselineByChannel = new Map<string, ChannelBaselineInfo>()
  const baselineChannels = channelIds
    .filter((id) => channelById.get(id)?.uploads_playlist_id)
    .slice(0, 10)
  const fetchChannelBaseline = async (
    channelId: string,
  ): Promise<ChannelBaselineInfo | null> => {
    const info = channelById.get(channelId)
    const playlistId = info?.uploads_playlist_id
    if (!info || !playlistId) return null
    const playlist = await youtubeApi<YouTubePlaylistItemsResponse>('playlistItems', {
      part: 'snippet,contentDetails',
      playlistId,
      maxResults: '10',
    })
    const ids: string[] = []
    for (const entry of playlist.items ?? []) {
      const id = entry.contentDetails?.videoId ?? entry.snippet?.resourceId?.videoId ?? null
      if (id && !ids.includes(id)) ids.push(id)
    }
    let baselineVideos: ChannelBaselineVideo[] = []
    if (ids.length > 0) {
      const recentResponse = await youtubeApi<{ items?: YouTubeVideoItem[] }>('videos', {
        part: 'snippet,statistics,contentDetails',
        id: ids.join(','),
        maxResults: String(ids.length),
      })
      baselineVideos = (recentResponse.items ?? []).map((item) => ({
        video_id: item.id,
        views: parseNumberOrNull(item.statistics?.viewCount),
        published_at:
          typeof item.snippet?.publishedAt === 'string' ? item.snippet.publishedAt : null,
      }))
    }
    const ageDays = computeChannelAgeDays(info.published_at)
    const growth = computeGrowthSignal(baselineVideos)
    return {
      source: 'channel_uploads',
      videos: baselineVideos,
      growth_status: growth.status,
      growth_multiplier: growth.multiplier,
      channel_age_days: ageDays,
      channel_video_count: info.video_count,
      channel_stage: classifyChannelStage({
        subscribers: info.subscriber_count,
        channel_age_days: ageDays,
        video_count: info.video_count,
      }),
    }
  }
  for (let index = 0; index < baselineChannels.length; index += 4) {
    const batch = baselineChannels.slice(index, index + 4)
    const results = await Promise.all(
      batch.map(async (channelId) => {
        try {
          return [channelId, await fetchChannelBaseline(channelId)] as const
        } catch (error) {
          warnings.push(
            `Não foi possível analisar o histórico recente de um canal; usando a amostra da busca como fallback: ${sanitizeErrorMessage(error)}`.slice(
              0,
              260,
            ),
          )
          return [channelId, null] as const
        }
      }),
    )
    for (const [channelId, baseline] of results) {
      if (baseline && baseline.videos.length > 0) baselineByChannel.set(channelId, baseline)
    }
  }

  const baseVideos: RadarVideo[] = items.map((item) => {
    const snippet = item.snippet ?? {}
    const channelId = snippet.channelId ?? ''
    const channel = channelById.get(channelId)
    const thumbUrl =
      snippet.thumbnails?.high?.url ??
      snippet.thumbnails?.medium?.url ??
      snippet.thumbnails?.default?.url ??
      null
    return {
      video_id: item.id,
      title: typeof snippet.title === 'string' && snippet.title.trim() ? snippet.title.trim() : item.id,
      url: `https://www.youtube.com/watch?v=${item.id}`,
      channel_id: channelId,
      channel_title:
        (typeof snippet.channelTitle === 'string' && snippet.channelTitle.trim()) ||
        channel?.title ||
        'Canal não informado',
      channel_url: channel?.url ?? (channelId ? `https://www.youtube.com/channel/${channelId}` : null),
      subscriber_count: channel?.subscriber_count ?? null,
      hidden_subscriber_count: channel?.hidden_subscriber_count ?? false,
      published_at: typeof snippet.publishedAt === 'string' ? snippet.publishedAt : null,
      thumbnail_url: thumbUrl,
      view_count: parseNumberOrNull(item.statistics?.viewCount),
      like_count: parseNumberOrNull(item.statistics?.likeCount),
      comment_count: parseNumberOrNull(item.statistics?.commentCount),
      duration_seconds: parseDurationSeconds(item.contentDetails?.duration),
      description:
        typeof snippet.description === 'string' && snippet.description.trim()
          ? snippet.description.trim().slice(0, 600)
          : null,
      views_per_subscriber: null,
      performance_vs_channel_sample: null,
      channel_sample_size: 0,
      channel_baseline_source: 'none',
      channel_age_days: channel
        ? computeChannelAgeDays(channel.published_at)
        : null,
      channel_video_count: channel?.video_count ?? null,
      channel_stage: channel
        ? classifyChannelStage({
            subscribers: channel.subscriber_count,
            channel_age_days: computeChannelAgeDays(channel.published_at),
            video_count: channel.video_count,
          })
        : 'indefinido',
      growth_status: baselineByChannel.get(channelId)?.growth_status ?? 'indisponivel',
      growth_multiplier: baselineByChannel.get(channelId)?.growth_multiplier ?? null,
      video_age_days: computeVideoAgeDays(
        typeof snippet.publishedAt === 'string' ? snippet.publishedAt : null,
      ),
      views_per_day: null,
      opportunity_indicator: 'baixa',
      niche: '',
      subniche: '',
      strengths: [],
      attention_reason: '',
      outlier: false,
      outlier_reasons: [],
      is_small_channel: false,
      source: 'youtube_data_api_v3',
    }
  })

  const evaluated = baseVideos.map((video) => {
    const reasons: string[] = []
    const views = video.view_count
    const subscribers = video.subscriber_count
    const viewsPerSubscriber =
      views !== null && subscribers !== null && subscribers > 0
        ? round2(views / subscribers)
        : null
    const videoAgeDays = video.video_age_days
    const viewsPerDay =
      views !== null && videoAgeDays !== null ? round2(views / Math.max(1, videoAgeDays)) : null

    const baseline = baselineByChannel.get(video.channel_id)
    let baselineSource: RadarVideo['channel_baseline_source'] = 'none'
    let baselineValues: number[] = []
    if (baseline) {
      baselineValues = baseline.videos
        .filter((item) => item.video_id !== video.video_id && typeof item.views === 'number')
        .map((item) => item.views as number)
      if (baselineValues.length > 0) baselineSource = 'channel_uploads'
    }
    if (baselineValues.length === 0) {
      const siblings = baseVideos.filter(
        (other) =>
          other.channel_id === video.channel_id &&
          other.video_id !== video.video_id &&
          other.view_count !== null,
      )
      baselineValues = siblings
        .map((other) => other.view_count)
        .filter((value): value is number => value !== null)
      if (baselineValues.length > 0) baselineSource = 'query_sample'
    }
    const hasEnoughBaseline =
      baselineSource === 'channel_uploads'
        ? baselineValues.length >= 1
        : baselineValues.length >= Math.max(1, OUTLIER_CRITERIA.channel_sample_min_videos - 1)
    const baselineMedian =
      hasEnoughBaseline && baselineValues.length > 0 ? median(baselineValues) : null
    const performanceVsChannelSample =
      views !== null && baselineMedian !== null && baselineMedian > 0
        ? round2(views / baselineMedian)
        : null

    if (views !== null && views >= OUTLIER_CRITERIA.min_views) {
      if (
        viewsPerSubscriber !== null &&
        viewsPerSubscriber >= OUTLIER_CRITERIA.min_views_per_subscriber
      ) {
        reasons.push(
          `views/inscritos = ${viewsPerSubscriber.toLocaleString('pt-BR')}× (≥ ${OUTLIER_CRITERIA.min_views_per_subscriber}×; inscritos públicos: ${subscribers?.toLocaleString('pt-BR')})`,
        )
      }
      if (
        performanceVsChannelSample !== null &&
        performanceVsChannelSample >= OUTLIER_CRITERIA.min_multiplier_vs_channel_sample
      ) {
        reasons.push(
          `${performanceVsChannelSample.toLocaleString('pt-BR')}× a mediana de visualizações do próprio canal (${baselineValues.length} vídeo(s); ≥ ${OUTLIER_CRITERIA.min_multiplier_vs_channel_sample}×)`,
        )
      }
      if (
        videoAgeDays !== null &&
        videoAgeDays <= OUTLIER_CRITERIA.recent_video_days &&
        viewsPerDay !== null &&
        viewsPerDay >= OUTLIER_CRITERIA.recent_min_views_per_day &&
        ((performanceVsChannelSample !== null && performanceVsChannelSample >= 1.5) ||
          (viewsPerSubscriber !== null && viewsPerSubscriber >= 2))
      ) {
        reasons.push(
          `Vídeo recente (${videoAgeDays} dia(s)) com ${Math.round(viewsPerDay).toLocaleString('pt-BR')} visualizações/dia e tração acima do padrão do canal`,
        )
      }
    }

    const outlier = reasons.length > 0
    const opportunityIndicator: RadarVideo['opportunity_indicator'] =
      (outlier && ((viewsPerSubscriber ?? 0) >= 5 || (performanceVsChannelSample ?? 0) >= 3)) ||
      (outlier && (video.channel_stage === 'novo' || video.channel_stage === 'pequeno') && (performanceVsChannelSample ?? 0) >= 2)
        ? 'alta'
        : outlier ||
            (viewsPerSubscriber ?? 0) >= 2.5 ||
            (performanceVsChannelSample ?? 0) >= 1.8
          ? 'media'
          : 'baixa'
    const stage = video.channel_stage
    const growthStatus = baseline?.growth_status ?? 'indisponivel'
    const strengthInput = {
      views_per_subscriber: viewsPerSubscriber,
      performance_vs_channel_sample: performanceVsChannelSample,
      views_per_day: viewsPerDay,
      outlier_reasons: reasons,
      is_small_channel:
        subscribers !== null && subscribers <= OUTLIER_CRITERIA.small_channel_max_subscribers,
      channel_stage: stage,
      growth_status: growthStatus,
      subscriber_count: subscribers,
    }
    const strengths = deterministicStrengths(strengthInput)
    const attentionReason =
      reasons.length > 0
        ? `Chamou atenção por ${reasons[0].replace(/\.$/, '')}.`
        : viewsPerSubscriber !== null && viewsPerSubscriber >= 2
          ? `Desempenho relativo de ${viewsPerSubscriber.toLocaleString('pt-BR')}× visualizações por inscrito na amostra pública.`
          : 'Métricas públicas coletadas; ainda sem sinal forte de outlier.'
    return {
      ...video,
      views_per_subscriber: viewsPerSubscriber,
      performance_vs_channel_sample: performanceVsChannelSample,
      channel_sample_size: baselineValues.length,
      channel_baseline_source: baselineSource,
      channel_age_days: baseline?.channel_age_days ?? video.channel_age_days,
      channel_video_count: baseline?.channel_video_count ?? video.channel_video_count,
      channel_stage: baseline?.channel_stage ?? stage,
      growth_status: growthStatus,
      growth_multiplier: baseline?.growth_multiplier ?? null,
      video_age_days: videoAgeDays,
      views_per_day: viewsPerDay,
      opportunity_indicator: opportunityIndicator,
      strengths,
      attention_reason: attentionReason,
      outlier,
      outlier_reasons: reasons,
      is_small_channel:
        subscribers !== null && subscribers <= OUTLIER_CRITERIA.small_channel_max_subscribers,
    } satisfies RadarVideo
  })

  evaluated.sort((a, b) => {
    if (a.outlier !== b.outlier) return a.outlier ? -1 : 1
    const indicatorRank = { alta: 3, media: 2, baixa: 1 } as const
    if (indicatorRank[a.opportunity_indicator] !== indicatorRank[b.opportunity_indicator]) {
      return indicatorRank[b.opportunity_indicator] - indicatorRank[a.opportunity_indicator]
    }
    const aRelative = Math.max(a.performance_vs_channel_sample ?? 0, (a.views_per_subscriber ?? 0) / 3)
    const bRelative = Math.max(b.performance_vs_channel_sample ?? 0, (b.views_per_subscriber ?? 0) / 3)
    if (bRelative !== aRelative) return bRelative - aRelative
    return (b.views_per_day ?? -1) - (a.views_per_day ?? -1)
  })

  return {
    videos: evaluated,
    criteria: OUTLIER_CRITERIA,
    search_orders: searches.map((search) => search.order),
    warnings,
    queries_used: queriesUsed,
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function extractSearchItems(payload: Record<string, unknown>): Record<string, unknown>[] {
  const raw = payload.data ?? payload.results ?? payload.web
  if (Array.isArray(raw)) return raw.filter(isObject)
  if (isObject(raw)) {
    const nested = raw.web ?? raw.results ?? raw.items
    if (Array.isArray(nested)) return nested.filter(isObject)
  }
  return []
}

export async function collectWebSources(query: string): Promise<{
  sources: RadarWebSource[]
  warning: string | null
}> {
  try {
    const response = await firecrawlRequest<Record<string, unknown>>('/v2/search', {
      query:
      shortenSearchQuery(`${query} YouTube tendências`, MAX_SEARCH_QUERY_LENGTH) ||
      shortenSearchQuery(query, MAX_SEARCH_QUERY_LENGTH) ||
      'tendências YouTube',
      limit: 4,
    })
    const payload = response.data ?? {}
    if (payload.success === false) {
      const errorMessage =
        typeof payload.error === 'string' ? payload.error : 'resposta sem sucesso do Firecrawl'
      return {
        sources: [],
        warning: `Coleta complementar Firecrawl indisponível: ${errorMessage}`.slice(0, 300),
      }
    }
    const items = extractSearchItems(payload)
    const sources: RadarWebSource[] = []
    for (const item of items) {
      const rawUrl =
        typeof item.url === 'string'
          ? item.url
          : typeof item.link === 'string'
            ? item.link
            : null
      if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) continue
      const title =
        typeof item.title === 'string' && item.title.trim() ? item.title.trim() : null
      const rawDescription =
        typeof item.description === 'string'
          ? item.description
          : typeof item.snippet === 'string'
            ? item.snippet
            : typeof item.markdown === 'string'
              ? item.markdown
              : null
      const description =
        rawDescription && rawDescription.trim()
          ? rawDescription.trim().replace(/\s+/g, ' ').slice(0, 300)
          : null
      sources.push({ title, url: rawUrl, description, source: 'firecrawl' })
      if (sources.length >= 5) break
    }
    return { sources, warning: null }
  } catch (error) {
    return {
      sources: [],
      warning: `Coleta complementar Firecrawl indisponível: ${sanitizeErrorMessage(error)}`.slice(
        0,
        300,
      ),
    }
  }
}

function parseModelJson(content: string): Record<string, unknown> {
  let text = content.trim()
  const fenced = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  if (fenced) text = fenced[1].trim()
  try {
    const parsed = JSON.parse(text) as unknown
    if (isObject(parsed)) return parsed
  } catch {
    // tenta extrair o primeiro objeto JSON
  }
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start >= 0 && end > start) {
    try {
      const parsed = JSON.parse(text.slice(start, end + 1)) as unknown
      if (isObject(parsed)) return parsed
    } catch {
      // cai no erro abaixo
    }
  }
  throw new HttpError('A resposta do DeepSeek não pôde ser interpretada como JSON válido.', 502)
}

function normalizeAnalysis(
  raw: Record<string, unknown>,
  videos: RadarVideo[],
  webSources: RadarWebSource[],
): RadarAnalysis {
  const text = (value: unknown, maxLength: number): string =>
    typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
  const stringList = (value: unknown, limit: number): string[] =>
    Array.isArray(value)
      ? value
          .map((item) => (typeof item === 'string' ? item.trim() : ''))
          .filter(Boolean)
          .slice(0, limit)
      : []

  const knownVideoIds = new Set(videos.map((video) => video.video_id))
  const knownUrls = new Set<string>([
    ...videos.map((video) => video.url),
    ...webSources.map((source) => source.url),
  ])

  const summary = text(raw.summary, 4000)
  if (!summary) {
    throw new HttpError('A resposta do DeepSeek não contém um resumo interpretativo.', 502)
  }

  const themes = Array.isArray(raw.themes)
    ? raw.themes
        .filter(isObject)
        .map((item) => ({
          name: text(item.name, 160),
          why: text(item.why, 1200),
          evidence_video_ids: stringList(item.evidence_video_ids, 10).filter((id) =>
            knownVideoIds.has(id),
          ),
          evidence_urls: stringList(item.evidence_urls, 10).filter((url) => knownUrls.has(url)),
        }))
        .filter((item) => item.name)
        .slice(0, 10)
    : []

  const keywords = Array.isArray(raw.keywords)
    ? raw.keywords
        .filter(isObject)
        .map((item) => ({
          term: text(item.term, 160),
          intent: text(item.intent, 400),
          opportunity: text(item.opportunity, 600),
        }))
        .filter((item) => item.term)
        .slice(0, 20)
    : []

  const opportunities = Array.isArray(raw.opportunities)
    ? raw.opportunities
        .filter(isObject)
        .map((item) => ({
          title: text(item.title, 220),
          why: text(item.why, 1200),
          evidence_video_ids: stringList(item.evidence_video_ids, 10).filter((id) =>
            knownVideoIds.has(id),
          ),
          approaches: stringList(item.approaches, 6),
          title_suggestions: stringList(item.title_suggestions, 6),
        }))
        .filter((item) => item.title)
        .slice(0, 10)
    : []

  return {
    summary,
    themes,
    keywords,
    opportunities,
    risks: stringList(raw.risks, 8),
    next_data_to_collect: stringList(raw.next_data_to_collect, 8),
  }
}

export type RadarVideoInsight = {
  video_id: string
  niche: string
  subniche: string
  opportunity_indicator: 'alta' | 'media' | 'baixa'
  attention_reason: string
  strengths: string[]
}

function normalizeVideoInsights(
  raw: Record<string, unknown>,
  videos: RadarVideo[],
): Map<string, RadarVideoInsight> {
  const knownIds = new Set(videos.map((video) => video.video_id))
  const insights = new Map<string, RadarVideoInsight>()
  const entries = Array.isArray(raw.video_analyses) ? raw.video_analyses : []
  for (const item of entries) {
    if (!isObject(item)) continue
    const id = typeof item.video_id === 'string' ? item.video_id.trim() : ''
    if (!id || !knownIds.has(id) || insights.has(id)) continue
    const strengths = Array.isArray(item.strengths)
      ? item.strengths
          .map((value) => (typeof value === 'string' ? value.trim().slice(0, 180) : ''))
          .filter(Boolean)
          .slice(0, 4)
      : []
    const rawIndicator = typeof item.opportunity_indicator === 'string'
      ? item.opportunity_indicator.trim().toLowerCase()
      : ''
    const fallbackIndicator =
      videos.find((video) => video.video_id === id)?.opportunity_indicator ?? 'baixa'
    const indicator: RadarVideoInsight['opportunity_indicator'] =
      rawIndicator === 'alta' || rawIndicator === 'media' || rawIndicator === 'baixa'
        ? rawIndicator
        : fallbackIndicator
    insights.set(id, {
      video_id: id,
      niche: typeof item.niche === 'string' ? item.niche.trim().slice(0, 120) : '',
      subniche: typeof item.subniche === 'string' ? item.subniche.trim().slice(0, 120) : '',
      opportunity_indicator: indicator,
      attention_reason:
        typeof item.attention_reason === 'string'
          ? item.attention_reason.trim().slice(0, 420)
          : '',
      strengths,
    })
  }
  return insights
}

export async function analyzeMarketWithDeepSeek(input: {
  query: string
  kind: RadarKind
  criteria: RadarCriteria
  videos: RadarVideo[]
  webSources: RadarWebSource[]
  warnings: string[]
  channelProfile?: Record<string, unknown> | null
  channelContext?: Record<string, unknown> | null
}): Promise<{
  analysis: RadarAnalysis
  videoInsights: Map<string, RadarVideoInsight>
  model: string
  usage: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } | null
}> {
  const focusByKind: Record<RadarKind, string> = {
    niche_scan:
      'Foque em mapear temas, subnichos, canais relevantes e sinais de potencial de crescimento presentes nos dados.',
    keyword_scan:
      'Foque em palavras-chave, variações, intenção de busca e oportunidades de conteúdo sustentadas pelos dados.',
    outlier_scan:
      'Foque em explicar os padrões dos vídeos classificados como fora da curva segundo os critérios fornecidos, sem inventar métricas.',
    opportunity_scan:
      'Foque em priorizar oportunidades de conteúdo promissoras, explicando por que foram identificadas e sugerindo abordagens e títulos.',
  }

  const systemPrompt = `${buildSystemPrompt(getAgent('market-researcher'), 'json')}

Você está executando o Radar de Mercado da plataforma. ${focusByKind[input.kind]}

Regras adicionais obrigatórias:
- Utilize exclusivamente os dados reais fornecidos no contexto (vídeos da YouTube Data API, fontes web do Firecrawl e critérios de outlier). Nunca invente métricas, vídeos, canais, URLs ou fontes.
- Em evidence_video_ids e evidence_urls, cite apenas IDs/URLs que existam no contexto. Se não houver evidência suficiente, deixe a lista vazia e explique a lacuna.
- Os critérios de classificação de outliers são fixos e transparentes; não reclassifique vídeos com métricas ausentes.
- Para cada vídeo em "video_analyses" (priorize no máximo 20 vídeos: outliers e melhores desempenhos relativos), informe em português do Brasil:
  * niche: segmento/nicho principal do vídeo (use o perfil do canal quando existir);
  * subniche: subtema específico do vídeo;
  * opportunity_indicator: "alta|media|baixa" conforme desempenho relativo real e oportunidade;
  * attention_reason: UMA frase curta explicando por que merece atenção;
  * strengths: 2 a 4 pontos fortes curtos e objetivos (até 90 caracteres cada), baseados apenas nos dados reais (ex.: premissa clara pelo título, tema com apelo emocional, canal pequeno com resultado expressivo, views/inscritos alto, tração recente). Não invente elementos que não estejam no título/descrição/métricas.
- Seja objetivo para caber no limite de saída: no máximo 5 temas, 10 palavras-chave, 5 oportunidades, 5 riscos e 5 próximos dados; textos com no máximo 2 frases.
- Retorne exclusivamente um objeto JSON com o schema:
{
  "summary": "resumo executivo objetivo em até 3 parágrafos",
  "themes": [{ "name": "tema ou subnicho", "why": "justificativa baseada nos dados", "evidence_video_ids": ["id"], "evidence_urls": ["url"] }],
  "keywords": [{ "term": "palavra-chave", "intent": "intenção de busca", "opportunity": "oportunidade de conteúdo" }],
  "opportunities": [{ "title": "oportunidade", "why": "por que foi identificada, citando evidências", "evidence_video_ids": ["id"], "approaches": ["abordagem"], "title_suggestions": ["título sugerido"] }],
  "risks": ["risco ou limitação dos dados"],
  "next_data_to_collect": ["dado que ajudaria a validar"],
  "video_analyses": [{ "video_id": "id", "niche": "nicho", "subniche": "subtema", "opportunity_indicator": "alta|media|baixa", "attention_reason": "motivo curto", "strengths": ["ponto forte curto"] }]
}`

  const buildContext = (compact: boolean) => ({
    query: input.query,
    kind: input.kind,
    criteria: input.criteria,
    channel_profile: input.channelProfile
      ? compact
        ? {
            main_niche: input.channelProfile.main_niche ?? null,
            subniches: input.channelProfile.subniches ?? [],
            audience: input.channelProfile.audience ?? [],
            content_formats: input.channelProfile.content_formats ?? [],
          }
        : input.channelProfile
      : null,
    channel_settings: input.channelContext ?? null,
    videos: (compact ? input.videos.slice(0, 12) : input.videos).map((video) => ({
      id: video.video_id,
      title: video.title,
      url: video.url,
      channel: video.channel_title,
      channel_id: video.channel_id,
      subscribers: video.subscriber_count,
      hidden_subscriber_count: video.hidden_subscriber_count,
      views: video.view_count,
      likes: video.like_count,
      comments: video.comment_count,
      published_at: video.published_at,
      duration_seconds: video.duration_seconds,
      views_per_subscriber: video.views_per_subscriber,
      performance_vs_channel_sample: video.performance_vs_channel_sample,
      channel_baseline_source: video.channel_baseline_source,
      channel_stage: video.channel_stage,
      growth_status: video.growth_status,
      video_age_days: video.video_age_days,
      views_per_day: video.views_per_day,
      opportunity_indicator: video.opportunity_indicator,
      is_outlier: video.outlier,
      outlier_reasons: video.outlier_reasons,
      is_small_channel: video.is_small_channel,
      description: typeof video.description === 'string' ? video.description.slice(0, compact ? 220 : 420) : null,
    })),
    web_sources: input.webSources,
    warnings: input.warnings,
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
            content: `Dados reais coletados pelas integrações:\n${JSON.stringify(buildContext(compact), null, 2)}`,
          },
        ],
        responseFormat: 'json',
        temperature: compact ? 0.2 : 0.3,
        maxTokens: 8192,
      })
      parsed = parseModelJson(attempt.content)
      result = attempt
      break
    } catch (error) {
      lastError = error instanceof Error ? error.message : 'erro de parsing'
      if (!(error instanceof SyntaxError) && !lastError.includes('JSON')) break
    }
  }
  if (!parsed || !result) {
    throw new HttpError(
      `${lastError || 'A resposta do DeepSeek não pôde ser interpretada como JSON válido.'} (caracteres=${result?.content?.length ?? 0})`,
      502,
    )
  }
  const analysis = normalizeAnalysis(parsed, input.videos, input.webSources)
  const videoInsights = normalizeVideoInsights(parsed, input.videos)
  return { analysis, videoInsights, model: result.model, usage: result.usage }
}
