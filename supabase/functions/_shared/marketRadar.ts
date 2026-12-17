import { buildSystemPrompt, getAgent } from './agents.ts'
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
  description: string
}

export const OUTLIER_CRITERIA: RadarCriteria = {
  min_views: 5000,
  min_views_per_subscriber: 3,
  min_multiplier_vs_channel_sample: 2,
  small_channel_max_subscribers: 100000,
  channel_sample_min_videos: 2,
  description:
    'Um vídeo é classificado como fora da curva quando possui ao menos 5.000 visualizações e atende a pelo menos um critério transparente: (a) visualizações/inscritos ≥ 3 usando os inscritos públicos do canal; ou (b) ≥ 2× a mediana de visualizações dos outros vídeos do mesmo canal presentes na amostra (quando o canal tem pelo menos 2 vídeos na amostra). Métricas ocultas ou indisponíveis não são estimadas.',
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
  outlier: boolean
  outlier_reasons: string[]
  is_small_channel: boolean
  source: 'youtube_data_api_v3'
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
  items?: Array<{ id?: { videoId?: string } }>
}

type YouTubeVideoItem = {
  id: string
  snippet?: {
    title?: string
    description?: string
    channelId?: string
    channelTitle?: string
    publishedAt?: string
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
  snippet?: { title?: string; customUrl?: string }
  statistics?: {
    hiddenSubscriberCount?: boolean
    subscriberCount?: string
    videoCount?: string
    viewCount?: string
  }
}

type YouTubeChannelListResponse = {
  items?: YouTubeChannelItem[]
}

type ChannelInfo = {
  title: string | null
  url: string | null
  subscriber_count: number | null
  hidden_subscriber_count: boolean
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

export async function collectYouTubeData(
  query: string,
  kind: RadarKind,
): Promise<{
  videos: RadarVideo[]
  criteria: RadarCriteria
  search_orders: string[]
  warnings: string[]
}> {
  const searches: Array<{ order: 'relevance' | 'viewCount'; maxResults: number }> =
    kind === 'outlier_scan'
      ? [
          { order: 'viewCount', maxResults: 15 },
          { order: 'relevance', maxResults: 15 },
        ]
      : [{ order: 'relevance', maxResults: 20 }]

  const videoIds: string[] = []
  const seenIds = new Set<string>()
  for (const search of searches) {
    const response = await youtubeApi<YouTubeSearchResponse>('search', {
      part: 'snippet',
      type: 'video',
      q: query,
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
  }

  if (videoIds.length === 0) {
    return {
      videos: [],
      criteria: OUTLIER_CRITERIA,
      search_orders: searches.map((search) => search.order),
      warnings: [],
    }
  }

  const videosResponse = await youtubeApi<YouTubeVideoListResponse>('videos', {
    part: 'snippet,statistics,contentDetails',
    id: videoIds.join(','),
    maxResults: String(videoIds.length),
  })
  const items = videosResponse.items ?? []
  const warnings: string[] = []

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
        part: 'snippet,statistics',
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
        })
      }
    } catch (error) {
      warnings.push(
        `Não foi possível obter inscritos dos canais (comparações por inscritos indisponíveis): ${sanitizeErrorMessage(error)}`.slice(
          0,
          300,
        ),
      )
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
      outlier: false,
      outlier_reasons: [],
      is_small_channel: false,
      source: 'youtube_data_api_v3',
    }
  })

  const viewsByChannel = new Map<string, number[]>()
  for (const video of baseVideos) {
    if (video.channel_id && video.view_count !== null) {
      const list = viewsByChannel.get(video.channel_id) ?? []
      list.push(video.view_count)
      viewsByChannel.set(video.channel_id, list)
    }
  }

  const evaluated = baseVideos.map((video) => {
    const reasons: string[] = []
    const views = video.view_count
    const subscribers = video.subscriber_count
    const viewsPerSubscriber =
      views !== null && subscribers !== null && subscribers > 0
        ? round2(views / subscribers)
        : null

    const channelViews = viewsByChannel.get(video.channel_id) ?? []
    // baseline: outros vídeos do mesmo canal na amostra (exclui o próprio vídeo)
    const siblings = baseVideos.filter(
      (other) =>
        other.channel_id === video.channel_id &&
        other.video_id !== video.video_id &&
        other.view_count !== null,
    )
    const channelSampleSize = channelViews.length
    const siblingViews = siblings
      .map((other) => other.view_count)
      .filter((value): value is number => value !== null)
    const baselineMedian =
      channelSampleSize >= OUTLIER_CRITERIA.channel_sample_min_videos && siblingViews.length > 0
        ? median(siblingViews)
        : null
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
          `${performanceVsChannelSample.toLocaleString('pt-BR')}× a mediana de visualizações dos outros vídeos do canal na amostra (${siblingViews.length} vídeo(s); ≥ ${OUTLIER_CRITERIA.min_multiplier_vs_channel_sample}×)`,
        )
      }
    }

    return {
      ...video,
      views_per_subscriber: viewsPerSubscriber,
      performance_vs_channel_sample: performanceVsChannelSample,
      channel_sample_size: channelSampleSize,
      outlier: reasons.length > 0,
      outlier_reasons: reasons,
      is_small_channel:
        subscribers !== null && subscribers <= OUTLIER_CRITERIA.small_channel_max_subscribers,
    } satisfies RadarVideo
  })

  evaluated.sort((a, b) => {
    if (a.outlier !== b.outlier) return a.outlier ? -1 : 1
    return (b.view_count ?? -1) - (a.view_count ?? -1)
  })

  return {
    videos: evaluated,
    criteria: OUTLIER_CRITERIA,
    search_orders: searches.map((search) => search.order),
    warnings,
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
      query: `${query} YouTube tendências`,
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

export async function analyzeMarketWithDeepSeek(input: {
  query: string
  kind: RadarKind
  criteria: RadarCriteria
  videos: RadarVideo[]
  webSources: RadarWebSource[]
  warnings: string[]
}): Promise<{
  analysis: RadarAnalysis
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
- Escreva em português do Brasil.
- Seja objetivo para caber no limite de saída: no máximo 5 temas, 10 palavras-chave, 5 oportunidades, 5 riscos e 5 próximos dados; textos com no máximo 2 frases.
- Retorne exclusivamente um objeto JSON com o schema:
{
  "summary": "resumo executivo objetivo em até 3 parágrafos",
  "themes": [{ "name": "tema ou subnicho", "why": "justificativa baseada nos dados", "evidence_video_ids": ["id"], "evidence_urls": ["url"] }],
  "keywords": [{ "term": "palavra-chave", "intent": "intenção de busca", "opportunity": "oportunidade de conteúdo" }],
  "opportunities": [{ "title": "oportunidade", "why": "por que foi identificada, citando evidências", "evidence_video_ids": ["id"], "approaches": ["abordagem"], "title_suggestions": ["título sugerido"] }],
  "risks": ["risco ou limitação dos dados"],
  "next_data_to_collect": ["dado que ajudaria a validar"]
}`

  const context = {
    query: input.query,
    kind: input.kind,
    criteria: input.criteria,
    videos: input.videos.map((video) => ({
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
      is_outlier: video.outlier,
      outlier_reasons: video.outlier_reasons,
      is_small_channel: video.is_small_channel,
      description: video.description,
    })),
    web_sources: input.webSources,
    warnings: input.warnings,
  }

  const result = await deepseekChat({
    messages: [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: `Dados reais coletados pelas integrações:\n${JSON.stringify(context, null, 2)}`,
      },
    ],
    responseFormat: 'json',
    temperature: 0.3,
    maxTokens: 6000,
  })

  let parsed: Record<string, unknown>
  try {
    parsed = parseModelJson(result.content)
  } catch (error) {
    throw new HttpError(
      `${
        error instanceof Error
          ? error.message
          : 'A resposta do DeepSeek não pôde ser interpretada como JSON válido.'
      } (finish_reason=${result.finishReason ?? 'desconhecido'}, caracteres=${result.content.length})`,
      502,
    )
  }
  const analysis = normalizeAnalysis(parsed, input.videos, input.webSources)
  return { analysis, model: result.model, usage: result.usage }
}
