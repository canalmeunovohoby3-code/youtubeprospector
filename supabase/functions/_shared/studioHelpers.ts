import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import {
  buildDeclaredIdentity,
  normalizeEditorialProfile,
  stringList,
  uniqueStrings,
} from './channelIntelligence.ts'
import { HttpError } from './http.ts'

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function uniqueTextList(values: unknown[], limit = 20, maxLength = 160): string[] {
  return uniqueStrings(values, limit, maxLength)
}

export function textList(value: unknown, limit = 20, maxLength = 160): string[] {
  return stringList(value, limit, maxLength)
}

function extractBalancedJson(text: string): string | null {
  const start = text.search(/[\[\{]/)
  if (start < 0) return null
  const open = text[start]
  const close = open === '{' ? '}' : ']'
  let depth = 0
  let inString = false
  let escaped = false
  for (let index = start; index < text.length; index += 1) {
    const char = text[index]
    if (inString) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }
    if (char === '"') {
      inString = true
      continue
    }
    if (char === open) depth += 1
    else if (char === close) {
      depth -= 1
      if (depth === 0) return text.slice(start, index + 1)
    }
  }
  return null
}

export function parseModelJsonObject(content: string, label = 'DeepSeek'): Record<string, unknown> {
  let text = content.replace(/^\uFEFF/, '').trim()
  text = text.replace(/```(?:json)?/gi, '').trim()
  const candidates: string[] = [text]
  const extracted = extractBalancedJson(text)
  if (extracted && extracted !== text) candidates.push(extracted)
  const withoutTrailingCommas = text.replace(/,\s*([}\]])/g, '$1')
  if (withoutTrailingCommas !== text) candidates.push(withoutTrailingCommas)
  const extractedNoTrailing = extracted ? extracted.replace(/,\s*([}\]])/g, '$1') : null
  if (extractedNoTrailing && !candidates.includes(extractedNoTrailing)) {
    candidates.push(extractedNoTrailing)
  }
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as unknown
      if (isObject(parsed)) return parsed
      if (Array.isArray(parsed)) return { items: parsed }
    } catch {
      // tenta próxima estratégia
    }
  }
  const firstBrace = text.indexOf('{')
  const balancedFromFirst = firstBrace >= 0 ? extractBalancedJson(text.slice(firstBrace)) : null
  if (balancedFromFirst) {
    try {
      const parsed = JSON.parse(balancedFromFirst) as unknown
      if (isObject(parsed)) return parsed
    } catch {
      // cai no erro abaixo
    }
  }
  throw new HttpError(`A resposta do ${label} não pôde ser interpretada como JSON válido.`, 502)
}

export function cleanText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

export function cleanStringList(value: unknown, limit: number, maxItemLength = 500): string[] {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => (typeof item === 'string' ? item.trim().slice(0, maxItemLength) : ''))
    .filter(Boolean)
    .slice(0, limit)
}

export function cleanNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value)
  }
  return null
}

export function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = cleanNumber(value)
  if (num === null) return fallback
  return Math.min(max, Math.max(min, Math.round(num)))
}

export type ChannelContext = {
  channel_id: string | null
  youtube_channel_id?: string | null
  handle?: string | null
  url?: string | null
  title: string | null
  niche: string | null
  description?: string | null
  is_owned: boolean | null
  language: string
  audience: string | null
  tone: string | null
  pillars: string[]
  duration_minutes: number | null
  monetization_goal: string | null
  notes: string | null
  declared_identity?: Record<string, unknown> | null
  channel_profile?: Record<string, unknown> | null
  segment?: Record<string, unknown> | null
  profile_generated_at?: string | null
  profile_source?: 'map' | 'fallback' | null
}

export async function loadLatestChannelProfile(
  client: SupabaseClient,
  channelId: string,
): Promise<{
  run_id: string
  generated_at: string | null
  profile: Record<string, unknown> | null
  segment: Record<string, unknown> | null
  result: Record<string, unknown>
} | null> {
  const { data } = await client
    .from('research_runs')
    .select('id,result,created_at')
    .eq('channel_id', channelId)
    .eq('kind', 'channel_map')
    .eq('status', 'completed')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (!data || !isObject(data.result)) return null
  const result = data.result as Record<string, unknown>
  const segment = isObject(result.segment) ? result.segment : null
  const storedProfile = isObject(result.channel_profile) ? result.channel_profile : null
  if (!storedProfile && !segment) return null
  const list = (value: unknown): string[] =>
    Array.isArray(value)
      ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : []
  // Compatibilidade com mapas antigos: deriva um perfil mínimo do segmento persistido.
  const profile: Record<string, unknown> | null =
    storedProfile ??
    (segment
      ? {
          schema_version: 0,
          derived_from_legacy_result: true,
          main_niche: typeof segment.main_segment === 'string' ? segment.main_segment : '',
          subniches: list(segment.subsegments),
          recurring_themes: [],
          content_formats: list(segment.content_formats),
          narrative_visual_characteristics: [],
          editorial_identity: '',
          audience: list(segment.audience_characteristics),
          competing_channels_and_formats: list(segment.competing_channels_and_formats),
          potential_topics: [],
          confidence: typeof segment.confidence === 'string' ? segment.confidence : 'media',
          confidence_reason:
            typeof segment.confidence_reason === 'string' && segment.confidence_reason
              ? segment.confidence_reason
              : 'Perfil derivado de um resultado anterior do Mapa de Mercado.',
          limitations: list(segment.limitations),
          evidence_items: Array.isArray(segment.evidence_items) ? segment.evidence_items : [],
        }
      : null)
  return {
    run_id: data.id as string,
    generated_at: (data.created_at as string | null) ?? null,
    profile,
    segment,
    result,
  }
}

export async function loadChannelContext(
  client: SupabaseClient,
  channelId: string | null | undefined,
): Promise<ChannelContext> {
  if (!channelId) {
    return {
      channel_id: null,
      youtube_channel_id: null,
      handle: null,
      url: null,
      title: null,
      niche: null,
      description: null,
      is_owned: null,
      language: 'pt-BR',
      audience: null,
      tone: null,
      pillars: [],
      duration_minutes: null,
      monetization_goal: null,
      notes: null,
      declared_identity: buildDeclaredIdentity(null, null),
      channel_profile: null,
      segment: null,
      profile_generated_at: null,
      profile_source: null,
    }
  }
  const { data: channel, error } = await client
    .from('channels')
    .select('*')
    .eq('id', channelId)
    .maybeSingle()
  if (error) throw new HttpError('Não foi possível carregar o canal.', 500)
  if (!channel) throw new HttpError('Canal não encontrado.', 404)

  const { data: settings } = await client
    .from('channel_settings')
    .select('*')
    .eq('channel_id', channelId)
    .maybeSingle()
  const latestProfile = await loadLatestChannelProfile(client, channelId)
  const declaredIdentity = buildDeclaredIdentity(channel, settings)
  const fallbackProfile = {
    schema_version: 0,
    derived_from_channel_settings: true,
    main_niche:
      (typeof channel.niche === 'string' && channel.niche) ||
      (typeof channel.title === 'string' ? channel.title : '') ||
      '',
    niche:
      (typeof channel.niche === 'string' && channel.niche) ||
      (typeof channel.title === 'string' ? channel.title : '') ||
      '',
    subniches: [],
    editorial_pillars: declaredIdentity.pillars,
    content_formats: [],
    narrative_visual_characteristics: [],
    editorial_identity:
      declaredIdentity.concept ||
      (typeof channel.description === 'string' ? channel.description : '') ||
      '',
    audience: declaredIdentity.audience ? [declaredIdentity.audience] : [],
    identity_inferred: {
      main_segment:
        (typeof channel.niche === 'string' && channel.niche) ||
        (typeof channel.title === 'string' ? channel.title : null),
      niche:
        (typeof channel.niche === 'string' && channel.niche) ||
        (typeof channel.title === 'string' ? channel.title : null),
      subniches: [],
      editorial_concept: declaredIdentity.concept || null,
      proposal: declaredIdentity.proposal || null,
      audience: declaredIdentity.audience ? [declaredIdentity.audience] : [],
      language: declaredIdentity.language || 'pt-BR',
      market_region: null,
    },
    identity_observed: {
      note: 'Perfil básico derivado das configurações/descrição cadastradas (sem Mapa de Mercado salvo).',
    },
    confidence: declaredIdentity.has_declared_input ? 'media' : 'baixa',
    confidence_reason:
      'Perfil básico derivado das configurações, nicho e descrição do canal; ainda sem análise completa dos vídeos pelo Mapa de Mercado.',
    limitations: ['Gere o Mapa de Mercado do canal para enriquecer o perfil com evidências dos vídeos.'],
    generated_at: null,
  }
  const baseProfile =
    latestProfile?.profile ??
    (latestProfile?.segment
      ? {
          derived_from_legacy_result: true,
          main_niche: latestProfile.segment.main_segment ?? null,
          subniches: latestProfile.segment.subsegments ?? [],
          content_formats: latestProfile.segment.content_formats ?? [],
          audience: latestProfile.segment.audience_characteristics ?? [],
          competing_channels_and_formats:
            latestProfile.segment.competing_channels_and_formats ?? [],
          confidence: latestProfile.segment.confidence ?? 'media',
          confidence_reason: latestProfile.segment.confidence_reason ?? null,
        }
      : fallbackProfile)
  const channelProfile = normalizeEditorialProfile(
    baseProfile,
    channel,
    settings,
    latestProfile?.segment ?? null,
  )

  return {
    channel_id: channel.id as string,
    youtube_channel_id:
      typeof channel.youtube_channel_id === 'string' ? channel.youtube_channel_id : null,
    handle: typeof channel.handle === 'string' ? channel.handle : null,
    url: typeof channel.url === 'string' ? channel.url : null,
    title: (channel.title as string | null) ?? null,
    niche: (channel.niche as string | null) ?? null,
    description: (channel.description as string | null) ?? null,
    is_owned: (channel.is_owned as boolean | null) ?? null,
    language: (settings?.language as string | undefined) || 'pt-BR',
    audience: (settings?.target_audience as string | null | undefined) ?? null,
    tone: (settings?.tone as string | null | undefined) ?? null,
    pillars: declaredIdentity.pillars,
    duration_minutes:
      typeof settings?.target_duration_minutes === 'number'
        ? (settings.target_duration_minutes as number)
        : null,
    monetization_goal:
      (settings?.monetization_goal as string | null | undefined) ?? null,
    notes: (settings?.notes as string | null | undefined) ?? null,
    declared_identity: declaredIdentity,
    channel_profile: channelProfile,
    segment: latestProfile?.segment ?? null,
    profile_generated_at: latestProfile?.generated_at ?? null,
    profile_source: latestProfile ? 'map' : 'fallback',
  }
}

export async function loadOwnedChannelIdentifiers(
  client: SupabaseClient,
  userId: string,
): Promise<Array<{ id: string; youtube_channel_id: string | null; title: string | null }>> {
  const { data } = await client
    .from('channels')
    .select('id,title,youtube_channel_id,is_owned')
    .eq('user_id', userId)
    .eq('is_owned', true)
  return (data ?? [])
    .filter((row) => isObject(row))
    .map((row) => ({
      id: String(row.id ?? ''),
      youtube_channel_id:
        typeof row.youtube_channel_id === 'string' && row.youtube_channel_id.trim()
          ? row.youtube_channel_id.trim()
          : null,
      title: typeof row.title === 'string' ? row.title : null,
    }))
    .filter((row) => row.id)
}

export async function recentIdeasContext(
  client: SupabaseClient,
  channelId: string | null | undefined,
  limit = 8,
): Promise<Array<{ id: string; title: string; hook: string | null; angle: string | null }>> {
  let query = client
    .from('content_ideas')
    .select('id,title,hook,angle,channel_id,created_at')
    .order('created_at', { ascending: false })
    .limit(limit)
  if (channelId) query = query.eq('channel_id', channelId)
  const { data } = await query
  return (data ?? [])
    .filter((row) => isObject(row))
    .map((row) => ({
      id: String(row.id ?? ''),
      title: typeof row.title === 'string' ? row.title : '',
      hook: typeof row.hook === 'string' ? row.hook : null,
      angle: typeof row.angle === 'string' ? row.angle : null,
    }))
    .filter((row) => row.id && row.title)
}

export async function recentResearchContext(client: SupabaseClient, limit = 3): Promise<unknown[]> {
  const { data, error } = await client
    .from('research_runs')
    .select('id,kind,query,summary,result,created_at,channel_id')
    .eq('status', 'completed')
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) return []
  return (data ?? []).map((run) => {
    const result = (run.result ?? {}) as Record<string, unknown>
    const analysis = (result.analysis ?? {}) as Record<string, unknown>
    const videos = Array.isArray(result.videos) ? (result.videos as Array<Record<string, unknown>>) : []
    const storedProfile = isObject(result.channel_profile) ? result.channel_profile : null
    const segment = isObject(result.segment) ? result.segment : null
    const channelRow = isObject(result.channel) ? result.channel : null
    const channelProfile =
      storedProfile || segment
        ? normalizeEditorialProfile(storedProfile, channelRow, null, segment)
        : null
    return {
      id: run.id,
      kind: run.kind,
      query: run.query,
      summary: run.summary,
      channel_id: run.channel_id ?? null,
      themes: Array.isArray(analysis.themes) ? analysis.themes : [],
      opportunities: Array.isArray(analysis.opportunities) ? analysis.opportunities : [],
      channel_profile: channelProfile,
      segment,
      videos: videos.slice(0, 12).map((video) => ({
        video_id: video.video_id,
        title: video.title,
        channel: video.channel_title ?? (isObject(result.channel) ? result.channel.title : null),
        channel_id: video.channel_id,
        views: video.view_count,
        subscribers: video.subscriber_count,
        published_at: video.published_at,
        ratio: video.views_per_subscriber ?? null,
        relative_performance: video.performance_vs_channel_sample ?? null,
        outlier: video.outlier,
        strengths: Array.isArray(video.strengths) ? video.strengths : [],
        url: video.url,
        thumbnail_url: video.thumbnail_url ?? null,
      })),
    }
  })
}

export async function competitorInsightsContext(client: SupabaseClient, limit = 3): Promise<unknown[]> {
  const [channelsRes, monitorsRes, snapshotsRes] = await Promise.all([
    client
      .from('channels')
      .select('id,title,is_owned,niche,handle,description,youtube_channel_id')
      .eq('is_owned', false),
    client.from('channel_monitors').select('id,channel_id'),
    client
      .from('channel_snapshots')
      .select('monitor_id,captured_at,metrics,raw_data')
      .order('captured_at', { ascending: false })
      .limit(30),
  ])
  if (channelsRes.error || monitorsRes.error || snapshotsRes.error) return []
  const channelById = new Map(
    (channelsRes.data ?? []).map((channel) => [channel.id as string, channel]),
  )
  const monitorToChannel = new Map(
    (monitorsRes.data ?? []).map((monitor) => [monitor.id as string, monitor.channel_id as string]),
  )
  const seenChannels = new Set<string>()
  const context: unknown[] = []
  for (const snapshot of snapshotsRes.data ?? []) {
    const channelId = monitorToChannel.get(snapshot.monitor_id as string)
    if (!channelId || seenChannels.has(channelId)) continue
    const channel = channelById.get(channelId)
    if (!channel) continue
    seenChannels.add(channelId)
    const metrics = (snapshot.metrics ?? {}) as Record<string, unknown>
    const raw = (snapshot.raw_data ?? {}) as Record<string, unknown>
    const videos = Array.isArray(raw.videos) ? (raw.videos as Array<Record<string, unknown>>) : []
    const latestProfile = await loadLatestChannelProfile(client, channelId)
    const profile = latestProfile?.profile ?? null
    context.push({
      channel_id: channelId,
      channel_title: channel.title,
      handle: channel.handle ?? null,
      niche: profile?.main_niche ?? channel.niche ?? null,
      editorial_identity:
        typeof profile?.editorial_identity === 'string' ? profile.editorial_identity : null,
      editorial_pillars: Array.isArray(profile?.editorial_pillars) ? profile.editorial_pillars : [],
      content_formats: Array.isArray(profile?.content_formats) ? profile.content_formats : [],
      audience: Array.isArray(profile?.audience) ? profile.audience : [],
      identity_declared: profile?.identity_declared ?? null,
      identity_observed: profile?.identity_observed ?? null,
      identity_inferred: profile?.identity_inferred ?? null,
      confidence: profile?.confidence ?? null,
      profile_updated_at: latestProfile?.generated_at ?? null,
      subscribers: metrics.subscriber_count,
      total_views: metrics.view_count,
      videos: videos.slice(0, 6).map((video) => ({
        title: video.title,
        views: video.view_count,
        url: video.url,
        outlier: video.outlier,
      })),
    })
    if (context.length >= limit) break
  }
  return context
}
