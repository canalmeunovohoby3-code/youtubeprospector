import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import { HttpError } from './http.ts'

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseModelJsonObject(content: string, label = 'DeepSeek'): Record<string, unknown> {
  let text = content.trim()
  const fenced = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  if (fenced) text = fenced[1].trim()
  try {
    const parsed = JSON.parse(text) as unknown
    if (isObject(parsed)) return parsed
  } catch {
    // tenta extrair o primeiro objeto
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
  channel_profile?: Record<string, unknown> | null
  segment?: Record<string, unknown> | null
  profile_generated_at?: string | null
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
      channel_profile: null,
      segment: null,
      profile_generated_at: null,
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

  return {
    channel_id: channel.id as string,
    title: (channel.title as string | null) ?? null,
    niche: (channel.niche as string | null) ?? null,
    description: (channel.description as string | null) ?? null,
    is_owned: (channel.is_owned as boolean | null) ?? null,
    language: (settings?.language as string | undefined) || 'pt-BR',
    audience: (settings?.target_audience as string | null | undefined) ?? null,
    tone: (settings?.tone as string | null | undefined) ?? null,
    pillars: Array.isArray(settings?.content_pillars)
      ? (settings.content_pillars as string[])
      : [],
    duration_minutes:
      typeof settings?.target_duration_minutes === 'number'
        ? (settings.target_duration_minutes as number)
        : null,
    monetization_goal:
      (settings?.monetization_goal as string | null | undefined) ?? null,
    notes: (settings?.notes as string | null | undefined) ?? null,
    channel_profile: latestProfile?.profile ?? null,
    segment: latestProfile?.segment ?? null,
    profile_generated_at: latestProfile?.generated_at ?? null,
  }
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
    const channelProfile = isObject(result.channel_profile) ? result.channel_profile : null
    const segment = isObject(result.segment) ? result.segment : null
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
    client.from('channels').select('id,title,is_owned,niche').eq('is_owned', false),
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
    context.push({
      channel_title: channel.title,
      niche: channel.niche,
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
