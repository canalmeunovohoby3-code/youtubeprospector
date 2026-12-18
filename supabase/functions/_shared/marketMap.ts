import { buildSystemPrompt, getAgent } from './agents.ts'
import { deepseekChat } from './deepseek.ts'
import { HttpError } from './http.ts'
import {
  MAX_SEARCH_QUERY_LENGTH,
  buildDeclaredIdentity,
  cleanText as cleanIntelligenceText,
  detectHandle,
  detectYoutubeChannelId,
  prepareSearchQueries,
  resolveChannelReference,
  resolveYoutubeChannelId,
  shortenSearchQuery,
  stringList as intelligenceStringList,
  uniqueStrings as intelligenceUniqueStrings,
} from './channelIntelligence.ts'
import {
  cleanStringList,
  cleanText,
  isObject,
  parseModelJsonObject,
} from './studioHelpers.ts'
import { youtubeApi } from './youtube.ts'

export {
  detectHandle,
  detectYoutubeChannelId,
  resolveChannelReference,
  resolveYoutubeChannelId,
}

export const MAP_CRITERIA = {
  min_views: 5000,
  min_views_per_subscriber: 3,
  min_multiplier_vs_channel_sample: 2,
  small_channel_max_subscribers: 100000,
  medium_channel_max_subscribers: 1000000,
  channel_sample_min_videos: 2,
  max_search_queries: 3,
  max_format_reference_queries: 2,
  candidates_to_enrich: 16,
  max_channels: 16,
  max_videos: 24,
  initial_channels_visible: 10,
  initial_videos_visible: 15,
  description:
    'Vídeo fora do padrão: pelo menos 5.000 visualizações e views/inscritos ≥ 3× (inscritos públicos) ou ≥ 2× a mediana dos outros vídeos do mesmo canal na amostra (quando há pelo menos 2 vídeos do canal). Canais pequenos: ≤ 100 mil inscritos; médios: ≤ 1 milhão (dados públicos, nunca estimados quando ocultos).',
}

type AnyRecord = Record<string, unknown>

type YouTubeChannelResponse = {
  items?: Array<{
    id: string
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
  }>
}

type YouTubeSearchResponse = {
  items?: Array<{
    id?: { videoId?: string; channelId?: string }
    snippet?: { channelId?: string }
  }>
}

type YouTubePlaylistItemsResponse = {
  nextPageToken?: string
  items?: Array<{
    contentDetails?: { videoId?: string }
    snippet?: { resourceId?: { videoId?: string } }
  }>
}

type YouTubeVideoResponse = {
  items?: Array<{
    id: string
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
    statistics?: { viewCount?: string; likeCount?: string; commentCount?: string }
    contentDetails?: { duration?: string }
  }>
}

function toNumber(value: unknown): number | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function parseDuration(value: unknown): number | null {
  if (typeof value !== 'string') return null
  const match = value.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/)
  if (!match) return null
  const total =
    Number(match[1] ?? 0) * 86400 +
    Number(match[2] ?? 0) * 3600 +
    Number(match[3] ?? 0) * 60 +
    Number(match[4] ?? 0)
  return Number.isFinite(total) ? total : null
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

export function sanitizeJsonSafe(value: unknown): unknown {
  if (typeof value === 'string') {
    const maybe = value as unknown as { toWellFormed?: () => string }
    const wellFormed =
      typeof maybe.toWellFormed === 'function' ? maybe.toWellFormed() : value
    return wellFormed.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
  }
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (Array.isArray(value)) return value.map(sanitizeJsonSafe)
  if (value && typeof value === 'object') {
    const output: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      output[key] = sanitizeJsonSafe(item)
    }
    return output
  }
  return value
}

function mapVideoItem(item: NonNullable<NonNullable<YouTubeVideoResponse['items']>[number]>): AnyRecord {
  const snippet = item.snippet ?? {}
  return {
    video_id: item.id,
    title: typeof snippet.title === 'string' && snippet.title.trim() ? snippet.title.trim() : item.id,
    url: `https://www.youtube.com/watch?v=${item.id}`,
    channel_id: snippet.channelId ?? '',
    channel_title: snippet.channelTitle ?? '',
    published_at: typeof snippet.publishedAt === 'string' ? snippet.publishedAt : null,
    thumbnail_url:
      snippet.thumbnails?.high?.url ??
      snippet.thumbnails?.medium?.url ??
      snippet.thumbnails?.default?.url ??
      null,
    view_count: toNumber(item.statistics?.viewCount),
    like_count: toNumber(item.statistics?.likeCount),
    comment_count: toNumber(item.statistics?.commentCount),
    duration_seconds: parseDuration(item.contentDetails?.duration),
    description:
      typeof snippet.description === 'string' ? snippet.description.trim().slice(0, 600) : null,
    tags: Array.isArray(snippet.tags) ? snippet.tags.slice(0, 15) : [],
    category_id: typeof snippet.categoryId === 'string' ? snippet.categoryId : null,
    source: 'youtube_data_api_v3',
  }
}

export function evaluateVideos(videos: AnyRecord[], subscriberCount: number | null): AnyRecord[] {
  const allViews = videos
    .map((video) => video.view_count)
    .filter((value): value is number => typeof value === 'number')
  const evaluated = videos.map((video) => {
    const views = typeof video.view_count === 'number' ? video.view_count : null
    const siblings = videos.filter(
      (other) => other.video_id !== video.video_id && typeof other.view_count === 'number',
    )
    const siblingViews = siblings
      .map((other) => other.view_count)
      .filter((value): value is number => typeof value === 'number')
    const baseline =
      allViews.length >= MAP_CRITERIA.channel_sample_min_videos && siblingViews.length > 0
        ? median(siblingViews)
        : null
    const viewsPerSubscriber =
      views !== null && subscriberCount !== null && subscriberCount > 0
        ? round2(views / subscriberCount)
        : null
    const performanceVsChannel =
      views !== null && baseline !== null && baseline > 0 ? round2(views / baseline) : null
    const reasons: string[] = []
    if (views !== null && views >= MAP_CRITERIA.min_views) {
      if (
        viewsPerSubscriber !== null &&
        viewsPerSubscriber >= MAP_CRITERIA.min_views_per_subscriber
      ) {
        reasons.push(
          `views/inscritos = ${viewsPerSubscriber.toLocaleString('pt-BR')}× (≥ ${MAP_CRITERIA.min_views_per_subscriber}×)`,
        )
      }
      if (
        performanceVsChannel !== null &&
        performanceVsChannel >= MAP_CRITERIA.min_multiplier_vs_channel_sample
      ) {
        reasons.push(
          `${performanceVsChannel.toLocaleString('pt-BR')}× a mediana dos outros vídeos do canal na amostra (≥ ${MAP_CRITERIA.min_multiplier_vs_channel_sample}×)`,
        )
      }
    }
    return {
      ...video,
      views_per_subscriber: viewsPerSubscriber,
      performance_vs_channel_sample: performanceVsChannel,
      outlier: reasons.length > 0,
      outlier_reasons: reasons,
    }
  })
  return evaluated
}

export type ChannelCategory = 'direct_competitor' | 'format_reference'

export type SegmentEvidenceItem = {
  statement: string
  video_ids: string[]
  video_titles: string[]
}

export type SelectedChannelData = {
  youtube_channel_id: string
  title: string
  handle: string | null
  url: string
  description: string | null
  thumbnail_url: string | null
  country: string | null
  published_at: string | null
  subscriber_count: number | null
  hidden_subscriber_count: boolean
  video_count: number | null
  view_count: number | null
  uploads_playlist_id: string | null
  videos: AnyRecord[]
  warnings: string[]
  used_snapshot_fallback: boolean
}

export async function fetchSelectedChannel(
  youtubeChannelId: string,
  fallbackVideos: AnyRecord[],
  extraWarnings: string[] = [],
): Promise<SelectedChannelData> {
  const response = await youtubeApi<YouTubeChannelResponse>('channels', {
    part: 'snippet,statistics,contentDetails',
    id: youtubeChannelId,
  })
  const item = response.items?.[0]
  if (!item) throw new HttpError('Canal selecionado não encontrado na YouTube Data API v3.', 404)
  const snippet = item.snippet ?? {}
  const hidden = Boolean(item.statistics?.hiddenSubscriberCount)
  const subscriberCount = hidden ? null : toNumber(item.statistics?.subscriberCount)
  const rawCustomUrl =
    typeof snippet.customUrl === 'string' && snippet.customUrl.trim() ? snippet.customUrl.trim() : null
  const handle = rawCustomUrl
    ? rawCustomUrl.startsWith('@')
      ? rawCustomUrl
      : `@${rawCustomUrl}`
    : null
  const uploadsPlaylistId = item.contentDetails?.relatedPlaylists?.uploads ?? null
  const warnings = [...extraWarnings]
  let videos: AnyRecord[] = []

  if (uploadsPlaylistId) {
    try {
      // Paginação controlada (até 50 uploads recentes) para uma amostra mais representativa.
      const ids: string[] = []
      let pageToken: string | undefined
      for (let page = 0; page < 2; page += 1) {
        const playlist = await youtubeApi<YouTubePlaylistItemsResponse>('playlistItems', {
          part: 'snippet,contentDetails',
          playlistId: uploadsPlaylistId,
          maxResults: '25',
          ...(pageToken ? { pageToken } : {}),
        })
        for (const entry of playlist.items ?? []) {
          const id = entry.contentDetails?.videoId ?? entry.snippet?.resourceId?.videoId ?? null
          if (id && !ids.includes(id)) ids.push(id)
        }
        pageToken = playlist.nextPageToken
        if (!pageToken || ids.length >= 50) break
      }
      for (let start = 0; start < ids.length; start += 50) {
        const chunk = ids.slice(start, start + 50)
        if (chunk.length === 0) continue
        const videosResponse = await youtubeApi<YouTubeVideoResponse>('videos', {
          part: 'snippet,statistics,contentDetails',
          id: chunk.join(','),
          maxResults: String(chunk.length),
        })
        videos.push(...(videosResponse.items ?? []).map(mapVideoItem))
      }
    } catch (error) {
      warnings.push(
        `Não foi possível carregar os vídeos públicos recentes: ${error instanceof Error ? error.message : 'erro'}`.slice(0, 300),
      )
    }
  }

  let usedSnapshotFallback = false
  if (videos.length === 0 && fallbackVideos.length > 0) {
    usedSnapshotFallback = true
    videos = fallbackVideos
    warnings.push(
      'A playlist pública não retornou vídeos; foram reutilizados os vídeos reais do último snapshot salvo do canal.',
    )
  }

  return {
    youtube_channel_id: item.id,
    title: typeof snippet.title === 'string' && snippet.title.trim() ? snippet.title.trim() : item.id,
    handle,
    url: handle ? `https://www.youtube.com/${handle}` : `https://www.youtube.com/channel/${item.id}`,
    description:
      typeof snippet.description === 'string' && snippet.description.trim()
        ? snippet.description.trim()
        : null,
    thumbnail_url:
      snippet.thumbnails?.high?.url ??
      snippet.thumbnails?.medium?.url ??
      snippet.thumbnails?.default?.url ??
      null,
    country: typeof snippet.country === 'string' ? snippet.country : null,
    published_at: typeof snippet.publishedAt === 'string' ? snippet.publishedAt : null,
    subscriber_count: subscriberCount,
    hidden_subscriber_count: hidden,
    video_count: toNumber(item.statistics?.videoCount),
    view_count: toNumber(item.statistics?.viewCount),
    uploads_playlist_id: uploadsPlaylistId,
    videos,
    warnings,
    used_snapshot_fallback: usedSnapshotFallback,
  }
}

export type ChannelCadenceStats = {
  channel_age_days: number | null
  videos_analyzed: number
  uploads_span_days: number | null
  uploads_per_month: number | null
  median_days_between_uploads: number | null
  long_form_count: number
  short_count: number
  most_common_format: string | null
  most_common_duration_minutes: number | null
}

export type SegmentClassification = {
  main_segment: string
  subsegments: string[]
  recurring_themes: string[]
  editorial_pillars: string[]
  secondary_topics: string[]
  content_formats: string[]
  narrative_visual_characteristics: string[]
  narrative_types: string[]
  title_characteristics: string[]
  thumbnail_characteristics: string[]
  visual_style: string[]
  language_style: string
  editorial_identity: string
  audience_characteristics: string[]
  competing_channels_and_formats: string[]
  adjacent_channels_and_formats: string[]
  potential_topics: string[]
  language: string
  market_region: string
  editorial_summary: string
  confidence: 'alta' | 'media' | 'baixa'
  confidence_reason: string
  limitations: string[]
  evidence: string[]
  evidence_items: SegmentEvidenceItem[]
  search_queries: string[]
  format_reference_queries: string[]
  adjacent_market_queries: string[]
  cadence: ChannelCadenceStats
}

function selectRepresentativeVideos(videos: AnyRecord[], limit = 30): AnyRecord[] {
  const usable = videos.filter(
    (video) => typeof video.video_id === 'string' && typeof video.title === 'string',
  )
  if (usable.length <= limit) return usable
  const selected: AnyRecord[] = []
  const seen = new Set<string>()
  const add = (video: AnyRecord) => {
    const id = video.video_id as string
    if (seen.has(id) || selected.length >= limit) return
    seen.add(id)
    selected.push(video)
  }
  const withDates = [...usable].sort((a, b) => {
    const aTime = typeof a.published_at === 'string' ? new Date(a.published_at).getTime() : 0
    const bTime = typeof b.published_at === 'string' ? new Date(b.published_at).getTime() : 0
    return bTime - aTime
  })
  const withViews = [...usable].sort(
    (a, b) => ((b.view_count as number | null) ?? -1) - ((a.view_count as number | null) ?? -1),
  )
  // Recentes + melhores desempenhos + diversidade de categorias/formatos
  for (const video of withDates.slice(0, 15)) add(video)
  for (const video of withViews.slice(0, 10)) add(video)
  const categoryCounts = new Map<string, number>()
  for (const video of selected) {
    const key = String(video.category_id ?? 'unknown')
    categoryCounts.set(key, (categoryCounts.get(key) ?? 0) + 1)
  }
  for (const video of usable) {
    const key = String(video.category_id ?? 'unknown')
    if ((categoryCounts.get(key) ?? 0) < 4) {
      add(video)
      categoryCounts.set(key, (categoryCounts.get(key) ?? 0) + 1)
    }
    if (selected.length >= limit) break
  }
  for (const video of usable) add(video)
  return selected
}

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

function parseDate(value: unknown): Date | null {
  if (typeof value !== 'string' || !value.trim()) return null
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

export function computeChannelCadence(
  videos: AnyRecord[],
  channelPublishedAt: string | null,
): ChannelCadenceStats {
  const now = Date.now()
  const channelDate = parseDate(channelPublishedAt)
  const channelAgeDays = channelDate
    ? Math.max(0, Math.round((now - channelDate.getTime()) / 86400000))
    : null
  const timestamps = videos
    .map((video) => parseDate(video.published_at)?.getTime() ?? null)
    .filter((value): value is number => value !== null)
    .sort((a, b) => a - b)
  const spanDays =
    timestamps.length >= 2
      ? Math.max(1, Math.round((timestamps[timestamps.length - 1] - timestamps[0]) / 86400000))
      : null
  const gaps: number[] = []
  for (let index = 1; index < timestamps.length; index += 1) {
    gaps.push((timestamps[index] - timestamps[index - 1]) / 86400000)
  }
  const durations = videos
    .map((video) => video.duration_seconds)
    .filter((value): value is number => typeof value === 'number' && value > 0)
  const shorts = videos.filter(
    (video) => typeof video.duration_seconds === 'number' && video.duration_seconds <= 62,
  ).length
  const longForms = durations.length - shorts
  const bucketCounts = new Map<number, number>()
  for (const duration of durations) {
    const bucket = Math.max(1, Math.round(duration / 60))
    bucketCounts.set(bucket, (bucketCounts.get(bucket) ?? 0) + 1)
  }
  let commonBucket: number | null = null
  let commonCount = 0
  for (const [bucket, count] of bucketCounts) {
    if (count > commonCount) {
      commonBucket = bucket
      commonCount = count
    }
  }
  const mostCommonFormat =
    durations.length === 0 ? null : shorts > longForms ? 'short' : longForms > shorts ? 'long_form' : 'misto'
  return {
    channel_age_days: channelAgeDays,
    videos_analyzed: videos.length,
    uploads_span_days: spanDays,
    uploads_per_month:
      spanDays && spanDays > 0 && timestamps.length >= 2
        ? round1((timestamps.length - 1) / (spanDays / 30.44))
        : null,
    median_days_between_uploads: gaps.length > 0 ? round1(median(gaps)) : null,
    long_form_count: Math.max(0, longForms),
    short_count: shorts,
    most_common_format: mostCommonFormat,
    most_common_duration_minutes: commonBucket,
  }
}

export async function classifyChannelSegment(input: {
  channel: SelectedChannelData
  channelRow: AnyRecord
  settings: AnyRecord | null
  videos: AnyRecord[]
}): Promise<{ segment: SegmentClassification; model: string; usage: AnyRecord | null }> {
  const cadence = computeChannelCadence(input.videos, input.channel.published_at)
  const systemPrompt = `${buildSystemPrompt(getAgent('market-researcher'), 'json')}

Você está identificando automaticamente o perfil editorial e de mercado de QUALQUER canal do YouTube no Radar de Mercado.
Analise em conjunto: identidade declarada pelo criador nas configurações (notes, content_pillars, target_audience, tone, nicho cadastrado), descrição do canal e os títulos, descrições, tags, categorias, datas, durações e métricas reais dos vídeos publicados.
Regras obrigatórias:
- A identidade declarada e a descrição do canal têm PRIORIDADE para definir o posicionamento e o conceito editorial. Os vídeos publicados são evidência e exemplos do que já foi feito, não um limite para o futuro do canal.
- Quando o canal tiver poucos vídeos (3 a 8), NÃO deixe a amostra limitar ou estreitar o posicionamento: combine identidade declarada + descrição + evidências observadas; reduza a confiança da inferência se necessário, mas respeite a proposta declarada.
- Quando os vídeos abordarem temas variados, identifique primeiro o TERRITÓRIO/UNIVERSO EDITORIAL MAIS AMPLO (segmento guarda-chuva e conceito) e liste os pilares; NÃO reduza o canal a um único tema só porque alguns vídeos recentes falam dele. Exemplo universal: um canal de histórias sobre decisões e experiências da vida real não deve ser rotulado apenas como "finanças pessoais" só porque parte dos vídeos envolve dinheiro; finanças pode ser um dos pilares, não o território inteiro.
- Use uma lista de pilares editoriais ampla e distinta (sem repetir o mesmo tema com palavras diferentes); "main_segment" deve descrever o território editorial principal de forma clara, e "subsegments" os recortes específicos.
- A classificação é universal e dinâmica: não presuma nicho fixo por palavras isoladas; identifique o conceito editorial real a partir de identidade declarada, descrição e evidências dos vídeos.
- A classificação é universal: história, geografia, ciência, tecnologia, viagens, documentários, finanças, negócios, educação, entretenimento, esportes, games, culinária, música, cultura, natureza ou segmentos novos que surgirem dos dados.
- NÃO classifique apenas pelo nome ou por palavras isoladas; use evidências reais dos vídeos analisados.
- Nunca invente métricas, canais, vídeos ou tendências. Baseie cada conclusão nos dados fornecidos.
- Em "evidence", cada item deve citar uma afirmação objetiva observada e os IDs reais dos vídeos que a sustentam (use apenas IDs presentes em recent_videos).
- Diferencie claramente o que é observado nos vídeos do que é hipótese. Quando a amostra for pequena, incompleta ou sem descrições suficientes, retorne confidence "baixa" ou "media" e explique o motivo em confidence_reason.
- "format_reference_queries" são consultas para encontrar canais de OUTROS segmentos que usam formatos narrativos/estruturas inspiradoras (storytelling, experiências, desafios, simulações, POV etc.), não apenas concorrentes diretos.
- "adjacent_market_queries" são consultas para mercados adjacentes (público ou temas vizinhos) que podem gerar referências úteis.
Retorne exclusivamente JSON:
{
  "main_segment": "segmento principal em linguagem natural",
  "subsegments": ["subsegmento"],
  "recurring_themes": ["tema recorrente observado nos vídeos"],
  "editorial_pillars": ["pilar editorial: tema/experiência estruturante do canal"],
  "secondary_topics": ["tema secundário relevante"],
  "content_formats": ["formato de conteúdo observado (ex.: animação ilustrada, storytelling, entrevista, tutorial)"],
  "narrative_visual_characteristics": ["característica narrativa ou visual observável"],
  "narrative_types": ["tipo de narrativa (ex.: história em primeira pessoa, explicação, investigação)"],
  "title_characteristics": ["padrão de título observado"],
  "thumbnail_characteristics": ["padrão de thumbnail observável nos dados disponíveis"],
  "visual_style": ["estilo visual observável"],
  "language_style": "linguagem/tom predominante em até 1 frase",
  "editorial_identity": "conceito/identidade editorial do canal em até 2 frases",
  "audience_characteristics": ["característica provável do público, baseada nos dados"],
  "competing_channels_and_formats": ["tipo de canal/formato que disputa a mesma audiência"],
  "adjacent_channels_and_formats": ["canal/formato de mercado adjacente"],
  "potential_topics": ["assunto com maior potencial dentro desse mercado"],
  "language": "idioma principal (ex.: pt-BR)",
  "market_region": "região/mercado principal quando identificável ou null",
  "editorial_summary": "resumo editorial objetivo em até 3 frases",
  "confidence": "alta|media|baixa",
  "confidence_reason": "por que a confiança é essa, citando a quantidade/qualidade dos dados dos vídeos",
  "evidence": [{ "statement": "evidência observada em vídeo(s) real(is)", "video_ids": ["id"] }],
  "search_queries": ["3 a 5 consultas curtas e diversificadas para concorrentes diretos, cobrindo pilares editoriais; evite usar o nome exato do próprio canal"],
  "format_reference_queries": ["2 a 4 consultas curtas para referências de formato em outros segmentos"],
  "adjacent_market_queries": ["1 a 3 consultas curtas para mercados adjacentes"]
}`

  const videoSummary = selectRepresentativeVideos(input.videos, 30).map((video) => ({
    id: video.video_id,
    title: video.title,
    views: video.view_count,
    published_at: video.published_at,
    duration_seconds: video.duration_seconds,
    category_id: video.category_id ?? null,
    description: typeof video.description === 'string' ? video.description.slice(0, 600) : null,
    tags: Array.isArray(video.tags) ? video.tags.slice(0, 15) : [],
  }))

  const result = await deepseekChat({
    messages: [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: JSON.stringify(
          {
            channel: {
              title: input.channel.title,
              description: input.channel.description,
              handle: input.channel.handle,
              country: input.channel.country,
              published_at: input.channel.published_at,
              subscriber_count: input.channel.subscriber_count,
              hidden_subscriber_count: input.channel.hidden_subscriber_count,
              video_count: input.channel.video_count,
              view_count: input.channel.view_count,
            },
            declared_identity: buildDeclaredIdentity(input.channelRow, input.settings),
            channel_settings: input.settings,
            registered_niche: input.channelRow.niche ?? null,
            video_sample_stats: {
              total_collected: input.videos.length,
              sample_analyzed: videoSummary.length,
              categories_observed: videoSummary.reduce<Record<string, number>>((acc, video) => {
                const key = String(video.category_id ?? 'unknown')
                acc[key] = (acc[key] ?? 0) + 1
                return acc
              }, {}),
            },
            computed_cadence: cadence,
            recent_videos: videoSummary,
          },
          null,
          2,
        ),
      },
    ],
    responseFormat: 'json',
    temperature: 0.3,
    maxTokens: 3200,
  })

  const parsed = parseModelJsonObject(result.content)
  const mainSegment = cleanText(parsed.main_segment, 200)
  if (!mainSegment) {
    throw new HttpError('O DeepSeek não retornou o segmento principal do canal.', 502)
  }
  const knownVideoTitles = new Map<string, string>()
  for (const video of input.videos) {
    if (typeof video.video_id === 'string' && typeof video.title === 'string') {
      knownVideoTitles.set(video.video_id, video.title)
    }
  }
  const evidenceItems: SegmentEvidenceItem[] = []
  const seenEvidence = new Set<string>()
  const rawEvidence = Array.isArray(parsed.evidence) ? parsed.evidence : []
  for (const raw of rawEvidence) {
    if (isObject(raw)) {
      const statement = cleanText(raw.statement ?? raw.why ?? raw.claim, 400)
      const rawIds = Array.isArray(raw.video_ids)
        ? raw.video_ids
        : typeof raw.video_id === 'string'
          ? [raw.video_id]
          : []
      const ids = cleanStringList(rawIds, 5, 80).filter((id) => knownVideoTitles.has(id))
      if (!statement || ids.length === 0) continue
      const key = `${statement}|${ids.join(',')}`
      if (seenEvidence.has(key)) continue
      seenEvidence.add(key)
      evidenceItems.push({
        statement,
        video_ids: ids,
        video_titles: ids.map((id) => knownVideoTitles.get(id) as string),
      })
    }
  }
  const limitations: string[] = []
  let usedFallbackEvidence = false
  if (evidenceItems.length === 0 && input.videos.length > 0) {
    const fallbackVideos = [...input.videos]
      .filter((video) => typeof video.video_id === 'string' && typeof video.title === 'string')
      .sort((a, b) => ((b.view_count as number | null) ?? -1) - ((a.view_count as number | null) ?? -1))
      .slice(0, 3)
    for (const video of fallbackVideos) {
      const id = video.video_id as string
      const title = video.title as string
      const views = typeof video.view_count === 'number' ? video.view_count : null
      const duration = typeof video.duration_seconds === 'number' ? video.duration_seconds : null
      const details = [
        views !== null ? `${views.toLocaleString('pt-BR')} visualizações` : null,
        duration !== null ? `${duration}s` : null,
      ]
        .filter(Boolean)
        .join(', ')
      evidenceItems.push({
        statement: `Vídeo analisado: "${title}"${details ? ` (${details})` : ''}.`,
        video_ids: [id],
        video_titles: [title],
      })
    }
    if (evidenceItems.length > 0) {
      usedFallbackEvidence = true
      limitations.push(
        'A IA não vinculou afirmações do segmento a vídeos específicos; as evidências exibidas são apenas a amostra real analisada.',
      )
    }
  }

  let confidence: SegmentClassification['confidence'] = ['alta', 'media', 'baixa'].includes(
    String(parsed.confidence),
  )
    ? (String(parsed.confidence) as SegmentClassification['confidence'])
    : 'media'
  if (input.videos.length === 0) {
    confidence = 'baixa'
    limitations.push('Nenhum vídeo público recente foi analisado; a classificação usa apenas dados do canal e configurações.')
  } else if (input.videos.length < 3) {
    confidence = 'baixa'
    limitations.push(`Amostra insuficiente: apenas ${input.videos.length} vídeo(s) público(s) analisado(s).`)
  } else if (usedFallbackEvidence) {
    confidence = 'baixa'
  } else if (evidenceItems.length === 0) {
    confidence = 'baixa'
    limitations.push('Não há evidências de vídeos suficientes para sustentar a classificação.')
  } else if (input.videos.length < 5 || evidenceItems.length < 2) {
    if (confidence === 'alta') confidence = 'media'
    limitations.push('Amostra ou evidências limitadas; confirme o nicho com mais vídeos antes de tratar a classificação como certeza.')
  }
  const baseConfidenceReason = cleanText(parsed.confidence_reason, 500)
  const confidenceReason =
    limitations.length > 0
      ? [baseConfidenceReason, ...limitations].filter(Boolean).join(' ')
      : baseConfidenceReason ||
        `Classificação baseada em ${input.videos.length} vídeo(s) reais analisado(s).`

  const contentFormats = cleanStringList(parsed.content_formats, 10, 160)
  const preparedSearch = prepareSearchQueries(
    Array.isArray(parsed.search_queries) ? parsed.search_queries : [],
    6,
    MAX_SEARCH_QUERY_LENGTH,
  )
  const searchQueries = preparedSearch.queries
  const preparedFormat = prepareSearchQueries(
    Array.isArray(parsed.format_reference_queries) ? parsed.format_reference_queries : [],
    5,
    MAX_SEARCH_QUERY_LENGTH,
  )
  let formatReferenceQueries = preparedFormat.queries
  if (formatReferenceQueries.length === 0) {
    formatReferenceQueries = prepareSearchQueries(
      [
        ...contentFormats.slice(0, 2).map((format) => `${format} storytelling`),
        'storytelling narrativo YouTube',
        'histórias em primeira pessoa POV',
      ],
      4,
      MAX_SEARCH_QUERY_LENGTH,
    ).queries
  }
  const preparedAdjacent = prepareSearchQueries(
    Array.isArray(parsed.adjacent_market_queries) ? parsed.adjacent_market_queries : [],
    4,
    MAX_SEARCH_QUERY_LENGTH,
  )
  if (
    preparedSearch.adjustments.length > 0 ||
    preparedFormat.adjustments.length > 0 ||
    preparedAdjacent.adjustments.length > 0
  ) {
    limitations.push(
      'Algumas consultas geradas excederam 120 caracteres e foram reorganizadas automaticamente em consultas curtas e independentes.',
    )
  }
  const declaredForPrompt = buildDeclaredIdentity(input.channelRow, input.settings)
  const segment: SegmentClassification = {
    main_segment: mainSegment,
    subsegments: cleanStringList(parsed.subsegments, 10, 160),
    recurring_themes: cleanStringList(parsed.recurring_themes, 10, 160),
    editorial_pillars: intelligenceUniqueStrings(
      [
        ...intelligenceStringList(parsed.editorial_pillars, 10, 180),
        ...(Array.isArray(declaredForPrompt.pillars) ? declaredForPrompt.pillars : []),
      ],
      10,
      180,
    ),
    secondary_topics: cleanStringList(parsed.secondary_topics, 10, 180),
    content_formats: contentFormats,
    narrative_visual_characteristics: cleanStringList(
      parsed.narrative_visual_characteristics,
      10,
      240,
    ),
    narrative_types: cleanStringList(parsed.narrative_types, 10, 200),
    title_characteristics: cleanStringList(parsed.title_characteristics, 8, 220),
    thumbnail_characteristics: cleanStringList(parsed.thumbnail_characteristics, 8, 220),
    visual_style: cleanStringList(parsed.visual_style, 8, 180),
    language_style: cleanText(parsed.language_style, 500),
    editorial_identity: cleanText(parsed.editorial_identity, 800),
    audience_characteristics: cleanStringList(parsed.audience_characteristics, 10, 240),
    competing_channels_and_formats: cleanStringList(
      parsed.competing_channels_and_formats,
      10,
      240,
    ),
    adjacent_channels_and_formats: cleanStringList(
      parsed.adjacent_channels_and_formats,
      10,
      240,
    ),
    potential_topics: cleanStringList(parsed.potential_topics, 10, 200),
    language: cleanIntelligenceText(parsed.language, 24) || String(declaredForPrompt.language ?? 'pt-BR'),
    market_region: cleanIntelligenceText(parsed.market_region, 160),
    editorial_summary: cleanText(parsed.editorial_summary, 1800),
    confidence,
    confidence_reason: confidenceReason,
    limitations,
    evidence: evidenceItems.map((item) => item.statement),
    evidence_items: evidenceItems,
    search_queries: (() => {
      if (searchQueries.length > 0) return searchQueries
      const fallback = prepareSearchQueries(
        [mainSegment, ...cleanStringList(parsed.subsegments, 3, 160)],
        3,
        MAX_SEARCH_QUERY_LENGTH,
      ).queries
      return fallback.length > 0 ? fallback : ['segmento do canal YouTube']
    })(),
    format_reference_queries: formatReferenceQueries,
    adjacent_market_queries: preparedAdjacent.queries,
    cadence,
  }
  return { segment, model: result.model, usage: result.usage }
}

export type CandidateChannel = {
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
  uploads_playlist_id: string | null
  appearances: number
  is_known_competitor: boolean
  category_hint: ChannelCategory
  discovery_queries: string[]
  stage: 'medium' | 'small' | 'large' | 'unknown'
  videos_analyzed: number
  videos: AnyRecord[]
  outlier_count: number
  average_views: number | null
  average_duration_seconds: number | null
  heuristic_score: number
}

function channelStage(subscribers: number | null): CandidateChannel['stage'] {
  if (subscribers === null) return 'unknown'
  if (subscribers <= MAP_CRITERIA.small_channel_max_subscribers) return 'small'
  if (subscribers <= MAP_CRITERIA.medium_channel_max_subscribers) return 'medium'
  return 'large'
}

export async function discoverCandidates(input: {
  segment: SegmentClassification
  selectedYoutubeId: string
  knownCompetitorIds: string[]
}): Promise<{
  candidates: CandidateChannel[]
  warnings: string[]
  stats: {
    queries_used: string[]
    searches_attempted: number
    searches_succeeded: number
    candidate_channels_found: number
    candidates_enriched: number
    format_reference_queries?: string[]
  }
}> {
  const warnings: string[] = []
  const queries = input.segment.search_queries
    .map((query) => query.trim())
    .filter(Boolean)
    .filter((query, index, all) => all.indexOf(query) === index)
    .slice(0, MAP_CRITERIA.max_search_queries)
  if (queries.length === 0) {
    queries.push(
      ...input.segment.subsegments.slice(0, 2).map((item) => item),
      input.segment.main_segment,
    )
  }
  const formatReferenceQueries = input.segment.format_reference_queries
    .map((query) => query.trim())
    .filter(Boolean)
    .filter((query) => !queries.includes(query))
    .filter((query, index, all) => all.indexOf(query) === index)
    .slice(0, MAP_CRITERIA.max_format_reference_queries)
  const channelIds = new Set<string>()
  const appearances = new Map<string, number>()
  const directCompetitorIds = new Set<string>()
  const formatReferenceIds = new Set<string>()
  const discoveryQueriesByChannel = new Map<string, string[]>()
  const addCandidate = (
    channelId: string | undefined | null,
    source: 'segment' | 'format_reference' | 'known',
    query?: string,
  ) => {
    if (!channelId || channelId === input.selectedYoutubeId) return
    channelIds.add(channelId)
    appearances.set(channelId, (appearances.get(channelId) ?? 0) + 1)
    if (source === 'format_reference') formatReferenceIds.add(channelId)
    else directCompetitorIds.add(channelId)
    if (query) {
      const current = discoveryQueriesByChannel.get(channelId) ?? []
      if (!current.includes(query)) current.push(query)
      discoveryQueriesByChannel.set(channelId, current)
    }
  }
  for (const id of input.knownCompetitorIds) {
    if (id && id !== input.selectedYoutubeId) {
      channelIds.add(id)
      if (!appearances.has(id)) appearances.set(id, 1)
      directCompetitorIds.add(id)
    }
  }

  let searchesAttempted = 0
  let searchesSucceeded = 0
  const videoQueries = queries.slice(0, 2)
  for (const query of videoQueries) {
    const safeQuery = shortenSearchQuery(query, MAX_SEARCH_QUERY_LENGTH)
    if (!safeQuery) {
      warnings.push(`Consulta de vídeo ignorada por ser inválida/longa demais (${query.length} caracteres).`)
      continue
    }
    if (safeQuery !== query) {
      warnings.push(`Consulta longa ajustada automaticamente: "${query.slice(0, 70)}…" → "${safeQuery}"`)
    }
    searchesAttempted += 1
    try {
      const response = await youtubeApi<YouTubeSearchResponse>('search', {
        part: 'snippet',
        type: 'video',
        q: safeQuery,
        maxResults: '15',
        order: 'relevance',
      })
      searchesSucceeded += 1
      for (const item of response.items ?? []) {
        addCandidate(item.snippet?.channelId, 'segment', safeQuery)
      }
    } catch (error) {
      warnings.push(
        `Busca de vídeos "${safeQuery}" falhou: ${error instanceof Error ? error.message : 'erro'}`.slice(0, 260),
      )
    }
  }
  const rawChannelQuery = queries[videoQueries.length] ?? queries[0] ?? input.segment.main_segment
  const channelQuery = shortenSearchQuery(rawChannelQuery, MAX_SEARCH_QUERY_LENGTH)
  if (channelQuery) {
    searchesAttempted += 1
    try {
      const response = await youtubeApi<YouTubeSearchResponse>('search', {
        part: 'snippet',
        type: 'channel',
        q: channelQuery,
        maxResults: '10',
      })
      searchesSucceeded += 1
      for (const item of response.items ?? []) {
        addCandidate(item.id?.channelId ?? item.snippet?.channelId ?? null, 'segment', channelQuery)
      }
    } catch (error) {
      warnings.push(
        `Busca de canais "${channelQuery}" falhou: ${error instanceof Error ? error.message : 'erro'}`.slice(0, 260),
      )
    }
  }
  // Referências de formato em outros segmentos (storytelling, experiências, desafios, simulações)
  for (const query of formatReferenceQueries) {
    const safeQuery = shortenSearchQuery(query, MAX_SEARCH_QUERY_LENGTH)
    if (!safeQuery) {
      warnings.push(`Consulta de referência ignorada por ser inválida/longa demais (${query.length} caracteres).`)
      continue
    }
    if (safeQuery !== query) {
      warnings.push(`Consulta de formato ajustada automaticamente: "${query.slice(0, 70)}…" → "${safeQuery}"`)
    }
    searchesAttempted += 1
    try {
      const response = await youtubeApi<YouTubeSearchResponse>('search', {
        part: 'snippet',
        type: 'video',
        q: safeQuery,
        maxResults: '12',
        order: 'relevance',
      })
      searchesSucceeded += 1
      for (const item of response.items ?? []) {
        addCandidate(item.snippet?.channelId, 'format_reference', safeQuery)
      }
    } catch (error) {
      warnings.push(
        `Busca de referência de formato "${safeQuery}" falhou: ${error instanceof Error ? error.message : 'erro'}`.slice(0, 260),
      )
    }
  }

  const candidateIds = Array.from(channelIds)
    .filter((id): id is string => typeof id === 'string' && /^UC[\w-]{10,}$/.test(id))
    .slice(0, 60)
  if (candidateIds.length === 0) {
    return {
      candidates: [],
      warnings,
      stats: {
        queries_used: [...queries, ...formatReferenceQueries],
        searches_attempted: searchesAttempted,
        searches_succeeded: searchesSucceeded,
        candidate_channels_found: 0,
        candidates_enriched: 0,
        format_reference_queries: formatReferenceQueries,
      },
    }
  }

  // A YouTube Data API aceita no máximo 50 IDs por filtro id em channels.list.
  const channelItems: NonNullable<YouTubeChannelResponse['items']> = []
  for (let start = 0; start < candidateIds.length; start += 50) {
    const batch = candidateIds.slice(start, start + 50)
    try {
      const response = await youtubeApi<YouTubeChannelResponse>('channels', {
        part: 'snippet,statistics,contentDetails',
        id: batch.join(','),
        maxResults: String(batch.length),
      })
      channelItems.push(...(response.items ?? []))
    } catch (error) {
      warnings.push(
        `Não foi possível carregar dados de parte dos canais candidatos: ${error instanceof Error ? error.message : 'erro'}`.slice(0, 260),
      )
    }
  }
  const terms = [
    input.segment.main_segment,
    ...input.segment.subsegments,
    ...input.segment.content_formats,
    ...input.segment.audience_characteristics,
  ]
    .join(' ')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 4)

  const candidates: CandidateChannel[] = channelItems
    .filter((item) => item.id !== input.selectedYoutubeId && /^UC[\w-]{10,}$/.test(item.id))
    .map((item) => {
      const snippet = item.snippet ?? {}
      const hidden = Boolean(item.statistics?.hiddenSubscriberCount)
      const subscriberCount = hidden ? null : toNumber(item.statistics?.subscriberCount)
      const title = typeof snippet.title === 'string' ? snippet.title : item.id
      const rawCustomUrl =
        typeof snippet.customUrl === 'string' && snippet.customUrl.trim()
          ? snippet.customUrl.trim()
          : null
      const handle = rawCustomUrl
        ? rawCustomUrl.startsWith('@')
          ? rawCustomUrl
          : `@${rawCustomUrl}`
        : null
      const description = typeof snippet.description === 'string' ? snippet.description : ''
      const haystack = `${title} ${description}`.toLowerCase()
      const overlap = terms.filter((term) => haystack.includes(term)).length
      const appearancesCount = appearances.get(item.id) ?? 1
      const stage = channelStage(subscriberCount)
      const known = input.knownCompetitorIds.includes(item.id)
      const categoryHint: ChannelCategory =
        known || directCompetitorIds.has(item.id) ? 'direct_competitor' : 'format_reference'
      const stageBonus = stage === 'small' ? 2 : stage === 'medium' ? 2 : stage === 'large' ? 0.5 : 0.5
      return {
        channel_id: item.id,
        title,
        handle,
        url: handle
          ? `https://www.youtube.com/${handle}`
          : `https://www.youtube.com/channel/${item.id}`,
        thumbnail_url:
          snippet.thumbnails?.high?.url ??
          snippet.thumbnails?.medium?.url ??
          snippet.thumbnails?.default?.url ??
          null,
        description: description.slice(0, 700),
        country: typeof snippet.country === 'string' ? snippet.country : null,
        subscriber_count: subscriberCount,
        hidden_subscriber_count: hidden,
        video_count: toNumber(item.statistics?.videoCount),
        view_count: toNumber(item.statistics?.viewCount),
        uploads_playlist_id: item.contentDetails?.relatedPlaylists?.uploads ?? null,
        appearances: appearancesCount,
        is_known_competitor: known,
        category_hint: categoryHint,
        discovery_queries: discoveryQueriesByChannel.get(item.id) ?? [],
        stage,
        videos_analyzed: 0,
        videos: [],
        outlier_count: 0,
        average_views: null,
        average_duration_seconds: null,
        heuristic_score:
          overlap * 1.5 +
          appearancesCount * 1.2 +
          stageBonus +
          (known ? 1.5 : 0) +
          (description ? 0.4 : 0),
      }
    })
    .sort((a, b) => b.heuristic_score - a.heuristic_score)
    .slice(0, MAP_CRITERIA.candidates_to_enrich)

  const enrichCandidate = async (candidate: CandidateChannel): Promise<CandidateChannel> => {
    if (!candidate.uploads_playlist_id) return candidate
    try {
      const playlist = await youtubeApi<YouTubePlaylistItemsResponse>('playlistItems', {
        part: 'snippet,contentDetails',
        playlistId: candidate.uploads_playlist_id,
        maxResults: '10',
      })
      const ids: string[] = []
      for (const entry of playlist.items ?? []) {
        const id = entry.contentDetails?.videoId ?? entry.snippet?.resourceId?.videoId ?? null
        if (id && !ids.includes(id)) ids.push(id)
      }
      if (ids.length === 0) return candidate
      const videosResponse = await youtubeApi<YouTubeVideoResponse>('videos', {
        part: 'snippet,statistics,contentDetails',
        id: ids.join(','),
        maxResults: String(ids.length),
      })
      const rawVideos = (videosResponse.items ?? []).map(mapVideoItem)
      const evaluated = evaluateVideos(rawVideos, candidate.subscriber_count)
      const sorted = [...evaluated].sort((a, b) => {
        const aO = a.outlier === true ? 1 : 0
        const bO = b.outlier === true ? 1 : 0
        if (aO !== bO) return bO - aO
        const aRatio = typeof a.views_per_subscriber === 'number' ? a.views_per_subscriber : -1
        const bRatio = typeof b.views_per_subscriber === 'number' ? b.views_per_subscriber : -1
        if (aRatio !== bRatio) return bRatio - aRatio
        return ((b.view_count as number | null) ?? -1) - ((a.view_count as number | null) ?? -1)
      })
      const durations = evaluated
        .map((video) => video.duration_seconds)
        .filter((value): value is number => typeof value === 'number')
      const views = evaluated
        .map((video) => video.view_count)
        .filter((value): value is number => typeof value === 'number')
      return {
        ...candidate,
        videos_analyzed: evaluated.length,
        videos: sorted.slice(0, 6),
        outlier_count: evaluated.filter((video) => video.outlier === true).length,
        average_views: views.length > 0 ? Math.round(views.reduce((a, b) => a + b, 0) / views.length) : null,
        average_duration_seconds:
          durations.length > 0
            ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
            : null,
      }
    } catch (error) {
      warnings.push(
        `Falha ao analisar vídeos de ${candidate.title}: ${error instanceof Error ? error.message : 'erro'}`.slice(0, 240),
      )
      return candidate
    }
  }

  const enriched: CandidateChannel[] = []
  for (let index = 0; index < candidates.length; index += 4) {
    const batch = candidates.slice(index, index + 4)
    const results = await Promise.all(batch.map((candidate) => enrichCandidate(candidate)))
    enriched.push(...results)
  }
  const withVideos = enriched.some((candidate) => candidate.videos_analyzed > 0)
  if (candidateIds.length > 0 && !withVideos) {
    warnings.push(
      'Nenhum vídeo público pôde ser analisado para os canais candidatos; seleção baseada apenas em dados de canais.',
    )
  }

  return {
    candidates: enriched,
    warnings,
    stats: {
      queries_used: [...queries, ...formatReferenceQueries],
      searches_attempted: searchesAttempted,
      searches_succeeded: searchesSucceeded,
      candidate_channels_found: channelIds.size,
      candidates_enriched: enriched.length,
      format_reference_queries: formatReferenceQueries,
    },
  }
}

export type MarketMapAnalysis = {
  channels: AnyRecord[]
  videos: AnyRecord[]
  themes: AnyRecord[]
  formats_with_potential: AnyRecord[]
  small_channels_with_results: AnyRecord[]
  underexplored_topics: AnyRecord[]
  opportunities: AnyRecord[]
  risks: string[]
  next_data_to_collect: string[]
}

export async function selectAndAnalyzeMarket(input: {
  selectedChannel: SelectedChannelData
  segment: SegmentClassification
  candidates: CandidateChannel[]
  criteria: typeof MAP_CRITERIA
}): Promise<{
  analysis: MarketMapAnalysis
  analysis_compat: AnyRecord
  model: string
  usage: AnyRecord | null
}> {
  const candidateById = new Map(input.candidates.map((candidate) => [candidate.channel_id, candidate]))
  const videoIndex = new Map<string, { video: AnyRecord; channel: CandidateChannel }>()
  for (const candidate of input.candidates) {
    for (const video of candidate.videos) {
      const id = typeof video.video_id === 'string' ? video.video_id : null
      if (id) videoIndex.set(id, { video, channel: candidate })
    }
  }

  const buildSelectionContext = (compact: boolean) => ({
    selected_channel: {
      id: input.selectedChannel.youtube_channel_id,
      title: input.selectedChannel.title,
      description: input.selectedChannel.description,
      subscriber_count: input.selectedChannel.subscriber_count,
      video_count: input.selectedChannel.video_count,
      view_count: input.selectedChannel.view_count,
    },
    segment: input.segment,
    criteria: input.criteria,
    candidates: (compact ? input.candidates.slice(0, 8) : input.candidates).map((candidate) => ({
      channel_id: candidate.channel_id,
      title: candidate.title,
      handle: candidate.handle,
      description: candidate.description.slice(0, compact ? 220 : 300),
      country: candidate.country,
      subscriber_count: candidate.subscriber_count,
      hidden_subscriber_count: candidate.hidden_subscriber_count,
      video_count: candidate.video_count,
      total_view_count: candidate.view_count,
      stage: candidate.stage,
      is_known_competitor: candidate.is_known_competitor,
      category_hint: candidate.category_hint,
      discovery_queries: candidate.discovery_queries,
      videos_analyzed: candidate.videos_analyzed,
      outlier_count: candidate.outlier_count,
      average_views: candidate.average_views,
      average_duration_seconds: candidate.average_duration_seconds,
      sample_videos: candidate.videos.slice(0, compact ? 3 : 4).map((video) => ({
        video_id: video.video_id,
        title: video.title,
        views: video.view_count,
        published_at: video.published_at,
        duration_seconds: video.duration_seconds,
        views_per_subscriber: video.views_per_subscriber,
        performance_vs_channel_sample: video.performance_vs_channel_sample,
        outlier: video.outlier,
        outlier_reasons: video.outlier_reasons,
      })),
    })),
  })

  const buildSelectionPrompt = (compact: boolean) => `${buildSystemPrompt(getAgent('market-researcher'), 'json')}

Você está concluindo o Mapa de Mercado de um canal do YouTube. Recebeu dados reais do canal selecionado, a classificação do segmento e canais candidatos com vídeos e métricas públicas reais.
Regras obrigatórias:
- Use exclusivamente IDs, canais, vídeos e métricas presentes no contexto. Nunca invente dados, métricas ou fontes.
- Ordene canais e vídeos por relevância editorial para a proposta do canal selecionado COMBINADA com desempenho relativo real (views/inscritos, desempenho vs mediana do próprio canal, outlier), não apenas por visualizações absolutas. Priorize canais pequenos/médios com resultados expressivos e formatos narrativos semelhantes.
- Não considere um canal semelhante apenas por palavras-chave parecidas: avalie proposta editorial, formatos, temas, público e desempenho.
- Separe OBRIGATORIAMENTE cada canal em uma das duas categorias:
  * "direct_competitor": proposta editorial e público semelhantes ao canal selecionado (concorrência direta).
  * "format_reference": canal de OUTRO segmento que utiliza formatos narrativos, experiências, desafios, simulações ou storytelling que possam inspirar conteúdos originais para o canal selecionado (referência de formato, não precisa disputar a mesma audiência).
  Use "category_hint" apenas como pista; valide pela descrição, vídeos e formatos reais. Inclua canais das duas categorias quando houver candidatos adequados no contexto.
- Em todas as evidências (evidence_video_ids/evidence_channel_ids), cite apenas IDs existentes no contexto.
- Diferencie claramente "basis": "dados_comprovados" (conclusão diretamente sustentada por vídeos/canais reais do contexto) ou "hipotese" (interpretação a validar).
- Seja MUITO conciso para caber no limite de saída: cada reason/why com no máximo 2 frases curtas (até 220 caracteres); no máximo 5 temas, 5 formatos, 5 canais pequenos, 5 assuntos pouco explorados, 5 oportunidades; cada lista approaches/title_suggestions com no máximo 3 itens curtos; riscos e próximos dados com no máximo 4 itens.
- Retorne no máximo ${compact ? 10 : MAP_CRITERIA.max_channels} canais e ${compact ? 15 : MAP_CRITERIA.max_videos} vídeos, em ordem de prioridade.
Retorne exclusivamente JSON (sem texto fora do JSON):
{
  "channels": [{ "channel_id": "id", "category": "direct_competitor|format_reference", "similarity_reason": "por que é concorrente direto ou referência de formato, com base em dados reais" }],
  "videos": [{ "video_id": "id", "relevance_reason": "por que este vídeo é interessante para o canal selecionado" }],
  "themes": [{ "name": "tema recorrente", "why": "explicação baseada nos dados", "evidence_video_ids": ["id"], "evidence_channel_ids": ["id"] }],
  "formats_with_potential": [{ "format": "formato", "why": "por que merece atenção", "evidence_video_ids": ["id"] }],
  "small_channels_with_results": [{ "channel_id": "id", "why": "resultado expressivo com evidências", "evidence_video_ids": ["id"] }],
  "underexplored_topics": [{ "topic": "assunto pouco explorado", "why": "justificativa", "basis": "dados_comprovados|hipotese", "evidence_video_ids": ["id"], "evidence_channel_ids": ["id"] }],
  "opportunities": [{ "title": "oportunidade de conteúdo original para o canal selecionado", "why": "por que foi identificada", "basis": "dados_comprovados|hipotese", "evidence_video_ids": ["id"], "evidence_channel_ids": ["id"], "approaches": ["abordagem"], "title_suggestions": ["título sugerido"] }],
  "risks": ["risco ou limitação"],
  "next_data_to_collect": ["próximo dado a validar"]
}`

  let parsed: Record<string, unknown> | null = null
  let result: Awaited<ReturnType<typeof deepseekChat>> | null = null
  let lastParseError = ''
  for (const compact of [false, true]) {
    try {
      const attemptResult = await deepseekChat({
        messages: [
          { role: 'system', content: buildSelectionPrompt(compact) },
          { role: 'user', content: JSON.stringify(buildSelectionContext(compact), null, 2) },
        ],
        responseFormat: 'json',
        temperature: compact ? 0.2 : 0.35,
        maxTokens: 8192,
      })
      parsed = parseModelJsonObject(attemptResult.content)
      result = attemptResult
      break
    } catch (error) {
      lastParseError = error instanceof Error ? error.message : 'erro de parsing'
    }
  }
  if (!parsed || !result) {
    throw new HttpError(
      `A resposta do DeepSeek não pôde ser interpretada como JSON válido (${lastParseError.slice(0, 140)}).`,
      502,
    )
  }

  const selectedChannels: Array<{
    candidate: CandidateChannel
    similarity_reason: string
    category: ChannelCategory
  }> = []
  const selectedChannelIds = new Set<string>()
  const rawChannels = Array.isArray(parsed.channels) ? parsed.channels.filter(isObject) : []
  for (const raw of rawChannels) {
    const id = cleanText(raw.channel_id, 80)
    if (!id || !candidateById.has(id) || selectedChannelIds.has(id)) continue
    selectedChannelIds.add(id)
    const candidate = candidateById.get(id) as CandidateChannel
    const rawCategory = cleanText(raw.category, 40)
    const category: ChannelCategory =
      rawCategory === 'format_reference'
        ? 'format_reference'
        : rawCategory === 'direct_competitor'
          ? 'direct_competitor'
          : candidate.category_hint
    selectedChannels.push({
      candidate,
      similarity_reason: cleanText(raw.similarity_reason, 900),
      category,
    })
    if (selectedChannels.length >= MAP_CRITERIA.max_channels) break
  }
  // Completa com candidatos reais restantes (motivo construído apenas com dados reais)
  if (selectedChannels.length < Math.min(MAP_CRITERIA.max_channels, input.candidates.length)) {
    const remaining = input.candidates
      .filter((candidate) => !selectedChannelIds.has(candidate.channel_id))
      .sort((a, b) => {
        if (b.outlier_count !== a.outlier_count) return b.outlier_count - a.outlier_count
        const aRatio = a.videos[0]?.views_per_subscriber
        const bRatio = b.videos[0]?.views_per_subscriber
        return (typeof bRatio === 'number' ? bRatio : -1) - (typeof aRatio === 'number' ? aRatio : -1)
      })
    for (const candidate of remaining) {
      selectedChannelIds.add(candidate.channel_id)
      const facts: string[] = []
      if (candidate.outlier_count > 0) facts.push(`${candidate.outlier_count} vídeo(s) fora do padrão na amostra`)
      if (candidate.average_views !== null)
        facts.push(`média de ${candidate.average_views.toLocaleString('pt-BR')} visualizações nos vídeos analisados`)
      const isFormatReference = candidate.category_hint === 'format_reference'
      const reason = facts.length > 0
        ? `${isFormatReference ? 'Referência de formato' : 'Canal semelhante'} por dados reais observados: ${facts.join('; ')}.`
        : isFormatReference
          ? 'Canal encontrado nas buscas de formatos narrativos; dados insuficientes de vídeos para justificativa mais específica.'
          : 'Canal encontrado nas buscas do segmento; dados insuficientes de vídeos para justificativa mais específica.'
      selectedChannels.push({
        candidate,
        similarity_reason: reason,
        category: candidate.category_hint,
      })
      if (selectedChannels.length >= MAP_CRITERIA.max_channels) break
    }
  }

  const channelOutput = selectedChannels.map(({ candidate, similarity_reason, category }) => ({
    channel_id: candidate.channel_id,
    title: candidate.title,
    handle: candidate.handle,
    url: candidate.url,
    thumbnail_url: candidate.thumbnail_url,
    description: candidate.description,
    country: candidate.country,
    subscriber_count: candidate.subscriber_count,
    hidden_subscriber_count: candidate.hidden_subscriber_count,
    video_count: candidate.video_count,
    view_count: candidate.view_count,
    stage: candidate.stage,
    is_small_or_medium: candidate.stage === 'small' || candidate.stage === 'medium',
    is_known_competitor: candidate.is_known_competitor,
    channel_category: category,
    category_hint: candidate.category_hint,
    discovery_queries: candidate.discovery_queries,
    videos_analyzed: candidate.videos_analyzed,
    outlier_count: candidate.outlier_count,
    average_views: candidate.average_views,
    average_duration_seconds: candidate.average_duration_seconds,
    similarity_reason: similarity_reason || '',
    videos: candidate.videos,
    source: 'youtube_data_api_v3',
  }))

  const selectedVideos: AnyRecord[] = []
  const selectedVideoIds = new Set<string>()
  const rawVideos = Array.isArray(parsed.videos) ? parsed.videos.filter(isObject) : []
  const addVideo = (videoId: string, reason: string) => {
    const entry = videoIndex.get(videoId)
    if (!entry || selectedVideoIds.has(videoId)) return
    selectedVideoIds.add(videoId)
    selectedVideos.push({
      ...entry.video,
      channel_title: entry.channel.title,
      channel_url: entry.channel.url,
      channel_thumbnail_url: entry.channel.thumbnail_url,
      subscriber_count: entry.channel.subscriber_count,
      hidden_subscriber_count: entry.channel.hidden_subscriber_count,
      is_small_or_medium: entry.channel.stage === 'small' || entry.channel.stage === 'medium',
      relevance_reason: reason,
      source: 'youtube_data_api_v3',
    })
  }
  for (const raw of rawVideos) {
    const id = cleanText(raw.video_id, 80)
    if (!id || !videoIndex.has(id)) continue
    addVideo(id, cleanText(raw.relevance_reason, 900))
    if (selectedVideos.length >= MAP_CRITERIA.max_videos) break
  }
  if (selectedVideos.length < Math.min(MAP_CRITERIA.max_videos, videoIndex.size)) {
    const remainingVideos = Array.from(videoIndex.entries())
      .map(([id, entry]) => ({ id, ...entry }))
      .filter((item) => !selectedVideoIds.has(item.id))
      .sort((a, b) => {
        const aO = a.video.outlier === true ? 1 : 0
        const bO = b.video.outlier === true ? 1 : 0
        if (aO !== bO) return bO - aO
        const aRelative = [
          typeof a.video.performance_vs_channel_sample === 'number'
            ? a.video.performance_vs_channel_sample
            : -1,
          typeof a.video.views_per_subscriber === 'number' ? a.video.views_per_subscriber : -1,
        ] as const
        const bRelative = [
          typeof b.video.performance_vs_channel_sample === 'number'
            ? b.video.performance_vs_channel_sample
            : -1,
          typeof b.video.views_per_subscriber === 'number' ? b.video.views_per_subscriber : -1,
        ] as const
        if (bRelative[0] !== aRelative[0]) return bRelative[0] - aRelative[0]
        if (bRelative[1] !== aRelative[1]) return bRelative[1] - aRelative[1]
        return (
          ((b.video.view_count as number | null) ?? -1) -
          ((a.video.view_count as number | null) ?? -1)
        )
      })
    for (const item of remainingVideos) {
      const reasons = Array.isArray(item.video.outlier_reasons)
        ? (item.video.outlier_reasons as string[])
        : []
      let reason = ''
      if (reasons.length > 0) {
        reason = `Fora do padrão nos dados públicos: ${reasons[0]}.`
      } else if (typeof item.video.views_per_subscriber === 'number') {
        reason = `Desempenho relativo real de ${item.video.views_per_subscriber.toLocaleString('pt-BR')}× visualizações por inscrito na amostra.`
      } else if (typeof item.video.view_count === 'number') {
        reason = `Vídeo com ${item.video.view_count.toLocaleString('pt-BR')} visualizações reais na amostra do canal.`
      } else {
        reason = 'Vídeo encontrado na amostra real do canal candidato.'
      }
      addVideo(item.id, reason)
      if (selectedVideos.length >= MAP_CRITERIA.max_videos) break
    }
  }

  const finalVideoIds = new Set<string>([
    ...selectedVideos.map((video) => video.video_id as string),
    ...channelOutput.flatMap((item) =>
      (item.videos as AnyRecord[]).map((video) => video.video_id as string),
    ),
  ])
  const finalChannelIds = new Set<string>(
    channelOutput.map((item) => item.channel_id as string),
  )
  const filterIds = (value: unknown, valid: Set<string>, limit = 12): string[] =>
    cleanStringList(value, limit, 120).filter((id) => valid.has(id))
  const filterBasis = (value: unknown): 'dados_comprovados' | 'hipotese' => {
    const lower = String(value ?? '').toLowerCase()
    return lower.includes('comprov') || lower.includes('dado') ? 'dados_comprovados' : 'hipotese'
  }

  const normalizeThemes = Array.isArray(parsed.themes)
    ? parsed.themes
        .filter(isObject)
        .map((item) => ({
          name: cleanText(item.name, 200),
          why: cleanText(item.why, 1200),
          evidence_video_ids: filterIds(item.evidence_video_ids, finalVideoIds, 10),
          evidence_channel_ids: filterIds(item.evidence_channel_ids, finalChannelIds, 10),
        }))
        .filter((item) => item.name)
        .slice(0, 12)
    : []
  const formats = Array.isArray(parsed.formats_with_potential)
    ? parsed.formats_with_potential
        .filter(isObject)
        .map((item) => ({
          format: cleanText(item.format, 240),
          why: cleanText(item.why, 1000),
          evidence_video_ids: filterIds(item.evidence_video_ids, finalVideoIds, 10),
        }))
        .filter((item) => item.format)
        .slice(0, 10)
    : []
  const smallChannels = Array.isArray(parsed.small_channels_with_results)
    ? parsed.small_channels_with_results
        .filter(isObject)
        .map((item) => ({
          channel_id: cleanText(item.channel_id, 80),
          why: cleanText(item.why, 1000),
          evidence_video_ids: filterIds(item.evidence_video_ids, finalVideoIds, 10),
        }))
        .filter((item) => finalChannelIds.has(item.channel_id))
        .slice(0, 10)
    : []
  const underexplored = Array.isArray(parsed.underexplored_topics)
    ? parsed.underexplored_topics
        .filter(isObject)
        .map((item) => {
          const evidenceVideoIds = filterIds(item.evidence_video_ids, finalVideoIds, 10)
          const evidenceChannelIds = filterIds(item.evidence_channel_ids, finalChannelIds, 10)
          const hasEvidence = evidenceVideoIds.length + evidenceChannelIds.length > 0
          return {
            topic: cleanText(item.topic, 240),
            why: cleanText(item.why, 1000),
            basis: hasEvidence ? filterBasis(item.basis) : 'hipotese' as const,
            evidence_video_ids: evidenceVideoIds,
            evidence_channel_ids: evidenceChannelIds,
          }
        })
        .filter((item) => item.topic)
        .slice(0, 10)
    : []
  const opportunities = Array.isArray(parsed.opportunities)
    ? parsed.opportunities
        .filter(isObject)
        .map((item) => {
          const evidenceVideoIds = filterIds(item.evidence_video_ids, finalVideoIds, 12)
          const evidenceChannelIds = filterIds(item.evidence_channel_ids, finalChannelIds, 12)
          const hasEvidence = evidenceVideoIds.length + evidenceChannelIds.length > 0
          return {
            title: cleanText(item.title, 260),
            why: cleanText(item.why, 1500),
            basis: hasEvidence ? filterBasis(item.basis) : 'hipotese' as const,
            evidence_video_ids: evidenceVideoIds,
            evidence_channel_ids: evidenceChannelIds,
            approaches: cleanStringList(item.approaches, 6, 500),
            title_suggestions: cleanStringList(item.title_suggestions, 6, 260),
          }
        })
        .filter((item) => item.title)
        .slice(0, 10)
    : []
  const risks = cleanStringList(parsed.risks, 8, 500)
  const nextData = cleanStringList(parsed.next_data_to_collect, 8, 500)
  if (channelOutput.length === 0 && input.candidates.length > 0) {
    throw new HttpError('O DeepSeek não retornou canais semelhantes válidos.', 502)
  }
  if (selectedVideos.length === 0 && videoIndex.size > 0) {
    throw new HttpError('O DeepSeek não retornou vídeos relevantes válidos.', 502)
  }

  const analysis: MarketMapAnalysis = {
    channels: channelOutput,
    videos: selectedVideos,
    themes: normalizeThemes,
    formats_with_potential: formats,
    small_channels_with_results: smallChannels,
    underexplored_topics: underexplored,
    opportunities,
    risks,
    next_data_to_collect: nextData,
  }

  const summary =
    input.segment.editorial_summary ||
    `Segmento identificado: ${input.segment.main_segment}. ${channelOutput.length} canal(is) semelhante(s) e ${selectedVideos.length} vídeo(s) relevante(s) analisados a partir de dados públicos reais.`
  const analysisCompat = {
    summary,
    themes: normalizeThemes.map((theme) => ({
      name: theme.name,
      why: theme.why,
      evidence_video_ids: theme.evidence_video_ids,
      evidence_urls: [],
    })),
    keywords: [],
    opportunities: opportunities.map((item) => ({
      title: item.title,
      why: item.why,
      evidence_video_ids: item.evidence_video_ids,
      approaches: item.approaches,
      title_suggestions: item.title_suggestions,
    })),
    risks,
    next_data_to_collect: nextData,
  }

  return { analysis, analysis_compat: analysisCompat, model: result.model, usage: result.usage }
}
