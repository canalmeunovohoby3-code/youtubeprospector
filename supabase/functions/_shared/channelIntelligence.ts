import { HttpError } from './http.ts'
import { youtubeApi } from './youtube.ts'

export type AnyRecord = Record<string, unknown>

export const RADAR_VIDEO_FORMATS = ['long', 'short', 'any'] as const
export type RadarVideoFormat = (typeof RADAR_VIDEO_FORMATS)[number]

export const RELEVANCE_LEVELS = ['alta', 'media', 'baixa', 'irrelevante'] as const
export type RelevanceLevel = (typeof RELEVANCE_LEVELS)[number]

export const PERFORMANCE_LEVELS = [
  'excepcional',
  'acima_do_habitual',
  'dentro_do_padrao',
  'abaixo_do_habitual',
  'dados_insuficientes',
] as const
export type PerformanceLevel = (typeof PERFORMANCE_LEVELS)[number]

export function isRecord(value: unknown): value is AnyRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function cleanText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

export const MAX_SEARCH_QUERY_LENGTH = 120

function cleanListMarker(value: string): string {
  return value
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:[\s•▪◦‣·*\-–—]+|\d+[.)]\s*)/, '')
    .trim()
}

export function uniqueStrings(values: unknown[], limit = 20, maxLength = 160): string[] {
  const seen = new Set<string>()
  const output: string[] = []
  for (const value of values) {
    if (typeof value !== 'string') continue
    const normalized = cleanListMarker(value)
    if (normalized.length < 2) continue
    const cleaned = normalized.slice(0, maxLength)
    const key = cleaned.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    output.push(cleaned)
    if (output.length >= limit) break
  }
  return output
}

const QUERY_STOPWORDS = new Set([
  'a', 'o', 'as', 'os', 'um', 'uma', 'uns', 'umas', 'de', 'da', 'do', 'das', 'dos',
  'e', 'ou', 'mas', 'para', 'por', 'sobre', 'com', 'sem', 'que', 'como', 'mais',
  'muito', 'muita', 'seu', 'sua', 'seus', 'suas', 'no', 'na', 'nos', 'nas', 'em',
  'ao', 'aos', 'à', 'às', 'the', 'and', 'of', 'for', 'with', 'to', 'in', 'on',
])

function compactQueryKeywords(text: string, maxLength: number): string | null {
  const words = cleanListMarker(text)
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .map((word) => word.trim())
    .filter((word) => word.length >= 3 && !QUERY_STOPWORDS.has(word.toLowerCase()))
  const unique: string[] = []
  const seen = new Set<string>()
  for (const word of words) {
    const key = word.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(word)
  }
  let result = ''
  for (const word of unique) {
    if (word.length > maxLength) continue
    const next = result ? `${result} ${word}` : word
    if (next.length > maxLength) break
    result = next
  }
  return result.length >= 2 ? result : null
}

/**
 * Quebra uma consulta longa em consultas curtas e independentes sem cortar palavras ao meio.
 * Primeiro tenta separar por pontuação/conectivos; se uma frase ainda exceder, compacta palavras-chave.
 */
export function splitLongSearchQuery(
  value: string,
  maxLength = MAX_SEARCH_QUERY_LENGTH,
): string[] {
  const normalized = cleanListMarker(value)
  if (normalized.length < 2) return []
  if (normalized.length <= maxLength) return [normalized]
  const results: string[] = []
  const push = (candidate: string) => {
    const cleaned = cleanListMarker(candidate)
    if (cleaned.length >= 2 && cleaned.length <= maxLength) {
      if (!results.some((item) => item.toLowerCase() === cleaned.toLowerCase())) results.push(cleaned)
    }
  }
  const segments = normalized
    .split(/\s*[.;:!?|•]+\s*|\s+-\s+/)
    .map((segment) => segment.trim())
    .filter((segment) => segment.length >= 2)
  const sourceSegments = segments.length > 0 ? segments : [normalized]
  for (const segment of sourceSegments) {
    if (segment.length <= maxLength) {
      push(segment)
      continue
    }
    const pieces = segment
      .split(/\s*,\s*|\s+(?:e|ou|mas|para|sobre|com)\s+/i)
      .map((piece) => piece.trim())
      .filter((piece) => piece.length >= 2)
    let current = ''
    for (const piece of pieces) {
      if (piece.length > maxLength) {
        if (current) {
          push(current)
          current = ''
        }
        const compact = compactQueryKeywords(piece, maxLength)
        if (compact) push(compact)
        continue
      }
      const next = current ? `${current} ${piece}` : piece
      if (next.length <= maxLength) {
        current = next
      } else {
        if (current) push(current)
        current = piece
      }
    }
    if (current) push(current)
  }
  if (results.length === 0) {
    const compact = compactQueryKeywords(normalized, maxLength)
    if (compact) results.push(compact)
  }
  return results
}

export function shortenSearchQuery(
  value: unknown,
  maxLength = MAX_SEARCH_QUERY_LENGTH,
): string | null {
  if (typeof value !== 'string') return null
  const queries = splitLongSearchQuery(value, maxLength)
  return queries[0] ?? null
}

export type QueryAdjustment = {
  original_excerpt: string
  original_length: number
  generated: string[]
}

export function prepareSearchQueries(
  values: unknown[],
  limit = 10,
  maxLength = MAX_SEARCH_QUERY_LENGTH,
): { queries: string[]; adjustments: QueryAdjustment[]; dropped: string[] } {
  const queries: string[] = []
  const adjustments: QueryAdjustment[] = []
  const dropped: string[] = []
  const seen = new Set<string>()
  for (const value of values) {
    if (typeof value !== 'string') continue
    const original = cleanListMarker(value)
    if (original.length < 2) continue
    const generated = splitLongSearchQuery(original, maxLength)
    if (generated.length === 0) {
      dropped.push(original.slice(0, 120))
      continue
    }
    if (original.length > maxLength) {
      adjustments.push({
        original_excerpt: original.slice(0, 100),
        original_length: original.length,
        generated,
      })
    }
    for (const query of generated) {
      const key = query.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      queries.push(query)
      if (queries.length >= limit) return { queries, adjustments, dropped }
    }
  }
  return { queries, adjustments, dropped }
}

export function stringList(value: unknown, limit = 20, maxLength = 160): string[] {
  return Array.isArray(value) ? uniqueStrings(value, limit, maxLength) : []
}

export function numberOrNull(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value)
  }
  return null
}

export function isShortFormVideo(video: AnyRecord): boolean {
  const duration = numberOrNull(video.duration_seconds)
  if (duration !== null && duration > 0 && duration <= 180) return true
  const title = typeof video.title === 'string' ? video.title : ''
  if (/#shorts?\b/i.test(title)) return true
  const url = typeof video.url === 'string' ? video.url : ''
  if (/youtube\.com\/shorts\//i.test(url)) return true
  return false
}

export function matchesVideoFormat(
  video: AnyRecord,
  format: RadarVideoFormat,
): boolean {
  if (format === 'any') return true
  const short = isShortFormVideo(video)
  return format === 'short' ? short : !short
}

export function relevanceRank(level: string | null | undefined): number {
  if (level === 'alta') return 4
  if (level === 'media') return 3
  if (level === 'baixa') return 2
  return 0
}

export function performanceRank(level: string | null | undefined): number {
  if (level === 'excepcional') return 5
  if (level === 'acima_do_habitual') return 4
  if (level === 'dentro_do_padrao') return 3
  if (level === 'abaixo_do_habitual') return 2
  return 1
}

export function normalizeRelevance(value: unknown): RelevanceLevel {
  const normalized = typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (normalized === 'alta' || normalized === 'media' || normalized === 'baixa') return normalized
  return 'irrelevante'
}

export function normalizePerformanceLevel(value: unknown): PerformanceLevel {
  const normalized = typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (
    normalized === 'excepcional' ||
    normalized === 'acima_do_habitual' ||
    normalized === 'dentro_do_padrao' ||
    normalized === 'abaixo_do_habitual'
  ) {
    return normalized
  }
  return 'dados_insuficientes'
}

export function computeOpportunityIndicator(
  relevance: RelevanceLevel,
  performance: PerformanceLevel,
): 'alta' | 'media' | 'baixa' {
  if (relevance === 'irrelevante' || relevance === 'baixa') return 'baixa'
  if (relevance === 'alta' && (performance === 'excepcional' || performance === 'acima_do_habitual')) {
    return 'alta'
  }
  if (
    (relevance === 'alta' && performance === 'dentro_do_padrao') ||
    (relevance === 'media' && (performance === 'excepcional' || performance === 'acima_do_habitual')) ||
    (relevance === 'media' && performance === 'dentro_do_padrao')
  ) {
    return 'media'
  }
  return 'baixa'
}

export function parseYoutubeDuration(value: unknown): number | null {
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

export function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100
}

// ---------------------------------------------------------------------------
// Identificação de canal (URL, @handle, ID) com validação real na YouTube API
// ---------------------------------------------------------------------------

export type ResolvedChannelReference = {
  youtube_channel_id: string
  handle: string | null
  url: string
  title: string | null
}

type ChannelLookupItem = {
  id?: string
  snippet?: {
    title?: string
    customUrl?: string
    description?: string
    thumbnails?: {
      high?: { url?: string }
      medium?: { url?: string }
      default?: { url?: string }
    }
  }
}

type ChannelLookupResponse = { items?: ChannelLookupItem[] }

function normalizeHandle(value: string | null | undefined): string | null {
  if (!value) return null
  const trimmed = value.trim()
  if (!trimmed) return null
  const withoutUrl = trimmed.match(/youtube\.com\/(@[\w.-]+)/i)?.[1] ?? trimmed
  if (!withoutUrl.startsWith('@')) return `@${withoutUrl}`
  return withoutUrl
}

function channelUrl(handle: string | null, id: string): string {
  return handle ? `https://www.youtube.com/${handle}` : `https://www.youtube.com/channel/${id}`
}

function mapLookupItem(item: ChannelLookupItem): ResolvedChannelReference | null {
  if (typeof item.id !== 'string' || !item.id) return null
  const handle = normalizeHandle(item.snippet?.customUrl)
  return {
    youtube_channel_id: item.id,
    handle,
    url: channelUrl(handle, item.id),
    title: typeof item.snippet?.title === 'string' ? item.snippet.title : null,
  }
}

export function detectYoutubeChannelId(channel: AnyRecord): string | null {
  if (typeof channel.youtube_channel_id === 'string' && channel.youtube_channel_id.trim()) {
    return channel.youtube_channel_id.trim()
  }
  const url = typeof channel.url === 'string' ? channel.url : ''
  const match = url.match(/youtube\.com\/channel\/(UC[\w-]+)/i)
  return match ? match[1] : null
}

export function detectHandle(channel: AnyRecord): string | null {
  if (typeof channel.handle === 'string' && channel.handle.trim()) return channel.handle.trim()
  const url = typeof channel.url === 'string' ? channel.url : ''
  const match = url.match(/youtube\.com\/(@[\w.-]+)/i)
  return match ? match[1] : null
}

async function resolveHandle(handle: string): Promise<ResolvedChannelReference> {
  const normalized = normalizeHandle(handle)
  if (!normalized) throw new HttpError('Handle do YouTube inválido.', 400)
  const response = await youtubeApi<ChannelLookupResponse>('channels', {
    part: 'snippet',
    forHandle: normalized,
  })
  const resolved = response.items?.[0] ? mapLookupItem(response.items[0]) : null
  if (!resolved) {
    throw new HttpError(
      `Canal não encontrado na YouTube Data API para o handle ${normalized}.`,
      404,
    )
  }
  const returnedHandle = normalizeHandle(response.items?.[0]?.snippet?.customUrl)
  if (
    returnedHandle &&
    returnedHandle.toLowerCase() !== normalized.toLowerCase() &&
    response.items?.[0]?.snippet?.customUrl
  ) {
    throw new HttpError(
      `O canal retornado (${returnedHandle}) não corresponde ao handle informado (${normalized}).`,
      400,
    )
  }
  return { ...resolved, handle: resolved.handle ?? normalized }
}

async function resolveChannelIdReference(channelId: string): Promise<ResolvedChannelReference> {
  const response = await youtubeApi<ChannelLookupResponse>('channels', {
    part: 'snippet',
    id: channelId,
  })
  const resolved = response.items?.[0] ? mapLookupItem(response.items[0]) : null
  if (!resolved) throw new HttpError('Canal não encontrado na YouTube Data API para o ID informado.', 404)
  if (resolved.youtube_channel_id !== channelId) {
    throw new HttpError('O ID retornado pela YouTube API não corresponde ao ID informado.', 400)
  }
  return resolved
}

export async function resolveChannelReference(reference: string): Promise<ResolvedChannelReference> {
  const raw = reference.trim()
  if (!raw) throw new HttpError('Informe a URL, @handle ou ID do canal do YouTube.', 400)

  if (/^UC[\w-]{10,}$/.test(raw)) {
    return resolveChannelIdReference(raw)
  }

  const channelUrlMatch = raw.match(/youtube\.com\/channel\/(UC[\w-]+)/i)
  if (channelUrlMatch) return resolveChannelIdReference(channelUrlMatch[1])

  const handle =
    raw.startsWith('@')
      ? raw
      : raw.match(/youtube\.com\/(@[\w.-]+)/i)?.[1] ??
        (!/^https?:\/\//i.test(raw) && !/\s|\//.test(raw) ? `@${raw}` : null)
  if (handle) return resolveHandle(handle)

  // URLs legadas /c/... ou /user/...: tenta resolver via busca oficial de canais e valida o resultado.
  const legacyMatch = raw.match(/youtube\.com\/(?:c|user)\/([\w.-]+)/i)
  if (legacyMatch) {
    const slug = legacyMatch[1]
    const response = await youtubeApi<{ items?: Array<{ id?: { channelId?: string } }> }>('search', {
      part: 'snippet',
      type: 'channel',
      q: slug,
      maxResults: '5',
    })
    const ids = Array.from(
      new Set(
        (response.items ?? [])
          .map((item) => item.id?.channelId)
          .filter((id): id is string => typeof id === 'string' && id.length > 0),
      ),
    )
    for (const id of ids) {
      const candidate = await resolveChannelIdReference(id)
      const handleKey = (candidate.handle ?? '').toLowerCase()
      const titleKey = (candidate.title ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '')
      if (handleKey === `@${slug.toLowerCase()}` || titleKey === slug.toLowerCase().replace(/[^a-z0-9]+/g, '')) {
        return candidate
      }
    }
    throw new HttpError(
      `Não foi possível validar o endereço legado informado (${raw}). Use a URL com /channel/ID ou @handle.`,
      400,
    )
  }

  throw new HttpError(
    'Endereço de canal inválido. Use URL completa do YouTube, @handle ou ID do canal.',
    400,
  )
}

export async function resolveYoutubeChannelId(channel: AnyRecord): Promise<string> {
  const existing = detectYoutubeChannelId(channel)
  if (existing) return existing
  const handle = detectHandle(channel)
  if (!handle) {
    throw new HttpError(
      'Canal sem ID do YouTube ou @handle cadastrado. Edite o canal em Meus Canais e informe o ID ou handle (ou use Atualizar dados).',
      400,
    )
  }
  const resolved = await resolveHandle(handle)
  return resolved.youtube_channel_id
}

// ---------------------------------------------------------------------------
// Perfil editorial central: identidade declarada x observada x inferida
// ---------------------------------------------------------------------------

export type DeclaredIdentity = {
  proposal: string | null
  concept: string | null
  pillars: string[]
  audience: string | null
  tone: string | null
  language: string
  registered_niche: string | null
  has_declared_input: boolean
}

function parseDeclaredPillars(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const parts: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') continue
    const segments = item
      .replace(/\*\*/g, '')
      .replace(/\r/g, '')
      .split(/\n+|(?=\s+\d+[.)]\s+)|(?=\s*[-•]\s+)/)
    for (const segment of segments) {
      const cleaned = cleanListMarker(segment)
        .replace(/^\d+[.)]\s*/, '')
        .replace(/\s*[—–-]\s*/g, ' — ')
        .replace(/\s+/g, ' ')
        .trim()
      if (cleaned.length >= 2) parts.push(cleaned.slice(0, 180))
    }
  }
  return uniqueStrings(parts, 12, 180)
}

export function buildDeclaredIdentity(
  channelRow: AnyRecord | null | undefined,
  settings: AnyRecord | null | undefined,
): DeclaredIdentity {
  const pillars = parseDeclaredPillars(settings?.content_pillars)
  const notes = cleanText(settings?.notes, 1600)
  const audience = cleanText(settings?.target_audience, 600)
  const tone = cleanText(settings?.tone, 300)
  const language = cleanText(settings?.language, 24) || 'pt-BR'
  const registeredNiche = cleanText(channelRow?.niche, 200)
  const hasDeclaredInput = Boolean(notes || pillars.length > 0 || audience || tone)
  return {
    proposal: notes || null,
    concept: notes || null,
    pillars,
    audience: audience || null,
    tone: tone || null,
    language,
    registered_niche: registeredNiche || null,
    has_declared_input: hasDeclaredInput,
  }
}

export function buildObservedIdentity(input: {
  videos: AnyRecord[]
  cadence?: AnyRecord | null
  categories?: Record<string, string>
}): AnyRecord {
  const videos = input.videos
  const categories = Array.from(
    new Set(
      videos
        .map((video) => {
          const id = typeof video.category_id === 'string' ? video.category_id : ''
          return id ? (input.categories?.[id] ?? `categoria_${id}`) : ''
        })
        .filter(Boolean),
    ),
  ).slice(0, 6)
  const durations = videos
    .map((video) => numberOrNull(video.duration_seconds))
    .filter((value): value is number => value !== null && value > 0)
  const averageDuration =
    durations.length > 0
      ? Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length / 60)
      : null
  const sampleTitles = videos
    .slice(0, 10)
    .map((video) => cleanText(video.title, 180))
    .filter(Boolean)
  const shortCount = videos.filter((video) => isShortFormVideo(video)).length
  return {
    sample_size: videos.length,
    sample_titles: sampleTitles,
    dominant_categories: categories,
    long_form_count: videos.length - shortCount,
    short_count: shortCount,
    average_duration_minutes: averageDuration,
    cadence: input.cadence ?? null,
    note:
      videos.length < 6
        ? 'Amostra pequena: a identidade observada representa apenas os poucos vídeos disponíveis e não deve limitar o posicionamento declarado.'
        : 'Identidade observada a partir dos vídeos públicos coletados.',
  }
}

export function normalizeEditorialProfile(
  rawProfile: unknown,
  channelRow?: AnyRecord | null,
  settings?: AnyRecord | null,
  legacySegment?: AnyRecord | null,
): AnyRecord {
  const raw = isRecord(rawProfile) ? rawProfile : {}
  const segment = isRecord(legacySegment) ? legacySegment : {}
  const declared = buildDeclaredIdentity(channelRow, settings)
  const existingDeclared = isRecord(raw.identity_declared) ? raw.identity_declared : {}
  const identityDeclared = {
    ...declared,
    ...existingDeclared,
    pillars: uniqueStrings([
      ...(Array.isArray(existingDeclared.pillars) ? existingDeclared.pillars : []),
      ...declared.pillars,
    ]),
    proposal:
      cleanText(existingDeclared.proposal, 1600) ||
      cleanText(declared.proposal, 1600) ||
      null,
    concept:
      cleanText(existingDeclared.concept, 1600) ||
      cleanText(declared.concept, 1600) ||
      null,
    audience:
      cleanText(existingDeclared.audience, 600) ||
      cleanText(declared.audience, 600) ||
      null,
    tone:
      cleanText(existingDeclared.tone, 300) ||
      cleanText(declared.tone, 300) ||
      null,
    has_declared_input:
      existingDeclared.has_declared_input === true || declared.has_declared_input === true,
  }

  const mainNiche =
    cleanText(raw.main_niche, 200) ||
    cleanText(segment.main_segment, 200) ||
    cleanText(channelRow?.niche, 200)
  const editorialIdentity =
    cleanText(raw.editorial_identity, 1200) ||
    cleanText(segment.editorial_identity, 1200) ||
    (identityDeclared.proposal as string | null) ||
    cleanText(channelRow?.description, 600)
  const inferredIdentity = isRecord(raw.identity_inferred)
    ? raw.identity_inferred
    : {
        main_segment: segment.main_segment ?? raw.main_niche ?? null,
        niche: mainNiche || null,
        subniches: Array.isArray(raw.subniches)
          ? raw.subniches
          : Array.isArray(segment.subsegments)
            ? segment.subsegments
            : [],
        editorial_concept: segment.editorial_identity ?? raw.editorial_identity ?? null,
        proposal: segment.editorial_summary ?? null,
        differential: raw.differential ?? null,
        audience: Array.isArray(raw.audience)
          ? raw.audience
          : Array.isArray(segment.audience_characteristics)
            ? segment.audience_characteristics
            : [],
        language: raw.language ?? (identityDeclared.language as string),
        market_region: raw.market_region ?? null,
      }
  const identityObserved = isRecord(raw.identity_observed)
    ? raw.identity_observed
    : {
        note: raw.derived_from_legacy_result
          ? 'Perfil derivado de resultado antigo do Mapa de Mercado.'
          : 'Identidade observada será atualizada ao gerar o Mapa de Mercado.',
      }

  return {
    ...raw,
    schema_version: Math.max(2, numberOrNull(raw.schema_version) ?? 0),
    main_niche: mainNiche || '',
    niche: cleanText(raw.niche, 200) || mainNiche || '',
    subniches: uniqueStrings([
      ...(Array.isArray(raw.subniches) ? raw.subniches : []),
      ...(Array.isArray(segment.subsegments) ? segment.subsegments : []),
    ]),
    recurring_themes: uniqueStrings([
      ...(Array.isArray(raw.recurring_themes) ? raw.recurring_themes : []),
      ...(Array.isArray(segment.recurring_themes) ? segment.recurring_themes : []),
    ]),
    content_formats: uniqueStrings([
      ...(Array.isArray(raw.content_formats) ? raw.content_formats : []),
      ...(Array.isArray(segment.content_formats) ? segment.content_formats : []),
    ]),
    narrative_visual_characteristics: uniqueStrings([
      ...(Array.isArray(raw.narrative_visual_characteristics)
        ? raw.narrative_visual_characteristics
        : []),
      ...(Array.isArray(segment.narrative_visual_characteristics)
        ? segment.narrative_visual_characteristics
        : []),
    ]),
    editorial_identity: editorialIdentity,
    editorial_pillars: uniqueStrings([
      ...(Array.isArray(raw.editorial_pillars) ? raw.editorial_pillars : []),
      ...(identityDeclared.pillars as string[]),
    ]),
    secondary_topics: stringList(raw.secondary_topics, 15, 180),
    potential_topics: uniqueStrings([
      ...(Array.isArray(raw.potential_topics) ? raw.potential_topics : []),
      ...(Array.isArray(segment.potential_topics) ? segment.potential_topics : []),
    ]),
    narrative_types: stringList(raw.narrative_types ?? raw.narrative_visual_characteristics, 12, 180),
    title_characteristics: stringList(raw.title_characteristics, 10, 200),
    thumbnail_characteristics: stringList(raw.thumbnail_characteristics, 10, 200),
    visual_style: stringList(raw.visual_style, 10, 180),
    language_style: cleanText(raw.language_style, 500) || null,
    language:
      cleanText(raw.language, 24) ||
      (identityDeclared.language as string) ||
      'pt-BR',
    market_region: cleanText(raw.market_region, 160) || null,
    usual_duration_minutes: numberOrNull(raw.usual_duration_minutes),
    posting_frequency: cleanText(raw.posting_frequency, 240) || null,
    audience: uniqueStrings([
      ...(Array.isArray(raw.audience) ? raw.audience : []),
      ...(Array.isArray(segment.audience_characteristics)
        ? segment.audience_characteristics
        : []),
    ]),
    competing_channels_and_formats: uniqueStrings([
      ...(Array.isArray(raw.competing_channels_and_formats)
        ? raw.competing_channels_and_formats
        : []),
      ...(Array.isArray(segment.competing_channels_and_formats)
        ? segment.competing_channels_and_formats
        : []),
    ]),
    adjacent_channels_and_formats: stringList(raw.adjacent_channels_and_formats, 10, 220),
    search_queries: uniqueStrings([
      ...(Array.isArray(raw.search_queries) ? raw.search_queries : []),
      ...(Array.isArray(segment.search_queries) ? segment.search_queries : []),
      ...(Array.isArray(raw.direct_queries) ? raw.direct_queries : []),
    ], 12, 140),
    direct_queries: uniqueStrings([
      ...(Array.isArray(raw.direct_queries) ? raw.direct_queries : []),
      ...(Array.isArray(raw.search_queries) ? raw.search_queries : []),
      ...(Array.isArray(segment.search_queries) ? segment.search_queries : []),
    ], 12, 140),
    format_reference_queries: uniqueStrings([
      ...(Array.isArray(raw.format_reference_queries) ? raw.format_reference_queries : []),
      ...(Array.isArray(segment.format_reference_queries) ? segment.format_reference_queries : []),
    ], 10, 140),
    adjacent_market_queries: uniqueStrings([
      ...(Array.isArray(raw.adjacent_market_queries) ? raw.adjacent_market_queries : []),
      ...(Array.isArray(segment.adjacent_market_queries) ? segment.adjacent_market_queries : []),
    ], 8, 140),
    evidence_items: Array.isArray(raw.evidence_items)
      ? raw.evidence_items
      : Array.isArray(segment.evidence_items)
        ? segment.evidence_items
        : [],
    confidence:
      cleanText(raw.confidence, 20) ||
      cleanText(segment.confidence, 20) ||
      'media',
    confidence_reason:
      cleanText(raw.confidence_reason, 600) ||
      cleanText(segment.confidence_reason, 600) ||
      null,
    limitations: uniqueStrings([
      ...(Array.isArray(raw.limitations) ? raw.limitations : []),
      ...(Array.isArray(segment.limitations) ? segment.limitations : []),
    ]),
    cadence: isRecord(raw.cadence) ? raw.cadence : isRecord(segment.cadence) ? segment.cadence : null,
    identity_declared: identityDeclared,
    identity_observed: identityObserved,
    identity_inferred: inferredIdentity,
    generated_at: cleanText(raw.generated_at, 60) || null,
  }
}

export function buildRadarQueryPlan(
  profile: AnyRecord | null,
  overrideQuery?: string | null,
): {
  primary_query: string
  direct_queries: string[]
  format_reference_queries: string[]
  adjacent_queries: string[]
  all_queries: string[]
  adjustments: QueryAdjustment[]
} {
  const p = profile ?? {}
  const declared = isRecord(p.identity_declared) ? p.identity_declared : {}
  const override = prepareSearchQueries([overrideQuery], 3, MAX_SEARCH_QUERY_LENGTH)
  const directValues = [
    p.main_niche,
    p.niche,
    // Pilares/temas vêm antes de subnichos genéricos; o texto livre é mantido como refinamento adicional.
    ...(Array.isArray(declared.pillars) ? declared.pillars : []),
    ...(Array.isArray(p.editorial_pillars) ? p.editorial_pillars : []),
    ...(Array.isArray(p.potential_topics) ? p.potential_topics : []),
    ...(Array.isArray(p.recurring_themes) ? p.recurring_themes : []),
    ...(Array.isArray(p.subniches) ? p.subniches : []),
    ...(Array.isArray(p.secondary_topics) ? p.secondary_topics : []),
    ...(Array.isArray(p.direct_queries) ? p.direct_queries : []),
    ...(Array.isArray(p.search_queries) ? p.search_queries : []),
    ...override.queries,
  ]
  const preparedDirect = prepareSearchQueries(directValues, 18, MAX_SEARCH_QUERY_LENGTH)
  const formatValues = [
    ...(Array.isArray(p.format_reference_queries) ? p.format_reference_queries : []),
    ...(Array.isArray(p.content_formats) ? p.content_formats : []).slice(0, 2),
    ...(Array.isArray(p.narrative_types) ? p.narrative_types : []).slice(0, 1),
  ]
  const preparedFormat = prepareSearchQueries(formatValues, 8, MAX_SEARCH_QUERY_LENGTH)
  const adjacentValues = [
    ...(Array.isArray(p.adjacent_market_queries) ? p.adjacent_market_queries : []),
    ...(Array.isArray(p.adjacent_channels_and_formats)
      ? p.adjacent_channels_and_formats
      : []),
  ]
  const preparedAdjacent = prepareSearchQueries(adjacentValues, 5, MAX_SEARCH_QUERY_LENGTH)
  const direct = preparedDirect.queries
  const formatQueries = preparedFormat.queries
  const adjacentQueries = preparedAdjacent.queries
  const all = uniqueStrings([...direct, ...formatQueries, ...adjacentQueries], 20, MAX_SEARCH_QUERY_LENGTH)
  const primary =
    override.queries[0] ||
    direct[0] ||
    formatQueries[0] ||
    adjacentQueries[0] ||
    'Pesquisa de mercado'
  return {
    primary_query: primary,
    direct_queries: direct.slice(0, 8),
    format_reference_queries: formatQueries.slice(0, 3),
    adjacent_queries: adjacentQueries.slice(0, 2),
    all_queries: all,
    adjustments: [
      ...override.adjustments,
      ...preparedDirect.adjustments,
      ...preparedFormat.adjustments,
      ...preparedAdjacent.adjustments,
    ],
  }
}
