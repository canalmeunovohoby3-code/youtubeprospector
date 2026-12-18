import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import { requireUser } from '../_shared/auth.ts'
import {
  errorResponse,
  handleOptions,
  HttpError,
  jsonResponse,
  methodNotAllowed,
  readJsonBody,
  sanitizeErrorMessage,
} from '../_shared/http.ts'
import { logOperation } from '../_shared/operationLog.ts'
import { seedVideoMonitoring } from '../_shared/radarMonitoring.ts'
import { getAdminClientOrNull } from '../_shared/secrets.ts'
import { youtubeApi } from '../_shared/youtube.ts'
import { runYouTubeAnalyticsCheck } from '../_shared/youtubeOAuth.ts'

const MIN_VIEWS = 5000
const MIN_VIEWS_PER_SUB = 3
const MIN_MEDIAN_MULTIPLIER = 2
const SMALL_CHANNEL_MAX_SUBS = 100000

type YouTubeChannelListResponse = {
  items?: Array<{
    id: string
    snippet?: {
      title?: string
      description?: string
      customUrl?: string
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

type YouTubePlaylistItemsResponse = {
  items?: Array<{
    contentDetails?: { videoId?: string }
    snippet?: { resourceId?: { videoId?: string } }
  }>
}

type YouTubeVideoListResponse = {
  items?: Array<{
    id: string
    snippet?: {
      title?: string
      description?: string
      channelId?: string
      channelTitle?: string
      publishedAt?: string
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

function parseDurationSeconds(value: unknown): number | null {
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

function detectChannelId(channel: Record<string, unknown>): string | null {
  if (typeof channel.youtube_channel_id === 'string' && channel.youtube_channel_id.trim()) {
    return channel.youtube_channel_id.trim()
  }
  const url = typeof channel.url === 'string' ? channel.url : ''
  const idMatch = url.match(/youtube\.com\/channel\/(UC[\w-]+)/i)
  if (idMatch) return idMatch[1]
  return null
}

function detectHandle(channel: Record<string, unknown>): string | null {
  if (typeof channel.handle === 'string' && channel.handle.trim()) return channel.handle.trim()
  const url = typeof channel.url === 'string' ? channel.url : ''
  const handleMatch = url.match(/youtube\.com\/(@[\w.-]+)/i)
  return handleMatch ? handleMatch[1] : null
}

/**
 * Coleta dados públicos do canal na YouTube Data API v3, cria snapshot no
 * histórico e, apenas para canal próprio conectado via OAuth, anexa métricas
 * privadas da YouTube Analytics API. Nunca simula métricas privadas de
 * concorrentes.
 */
Deno.serve(async (req) => {
  const preflight = handleOptions(req)
  if (preflight) return preflight
  if (req.method !== 'POST') return methodNotAllowed()

  let userId: string | null = null
  let client: SupabaseClient | null = null
  let channelIdForLog: string | null = null

  try {
    const auth = await requireUser(req)
    userId = auth.user.id
    client = auth.client

    const body = await readJsonBody(req)
    const action = typeof body.action === 'string' ? body.action.trim() : 'sync_channel'
    if (action !== 'sync_channel') {
      throw new HttpError('Ação inválida. Use "sync_channel".', 400)
    }
    const channelId = typeof body.channel_id === 'string' ? body.channel_id.trim() : ''
    if (!channelId) throw new HttpError('Informe o channel_id.', 400)
    channelIdForLog = channelId

    const { data: channel, error: channelError } = await auth.client
      .from('channels')
      .select('*')
      .eq('id', channelId)
      .maybeSingle()
    if (channelError) throw new HttpError('Não foi possível carregar o canal.', 500)
    if (!channel) throw new HttpError('Canal não encontrado.', 404)

    const isOwned = Boolean(channel.is_owned)
    let youtubeChannelId = detectChannelId(channel)
    const handle = detectHandle(channel)

    if (!youtubeChannelId) {
      if (!handle) {
        throw new HttpError(
          'Canal sem ID do YouTube ou @handle cadastrado. Edite o canal e informe o ID ou handle.',
          400,
        )
      }
      const lookup = await youtubeApi<YouTubeChannelListResponse>('channels', {
        part: 'id',
        forHandle: handle.startsWith('@') ? handle : `@${handle}`,
      })
      const foundId = lookup.items?.[0]?.id
      if (!foundId) {
        throw new HttpError('Canal não encontrado na YouTube Data API para o handle informado.', 404)
      }
      youtubeChannelId = foundId
    }

    const channelResponse = await youtubeApi<YouTubeChannelListResponse>('channels', {
      part: 'snippet,statistics,contentDetails',
      id: youtubeChannelId,
    })
    const item = channelResponse.items?.[0]
    if (!item) {
      throw new HttpError('Canal não encontrado na YouTube Data API v3.', 404)
    }

    const hiddenSubscribers = Boolean(item.statistics?.hiddenSubscriberCount)
    const subscriberCount = hiddenSubscribers
      ? null
      : toNumber(item.statistics?.subscriberCount)
    const viewCount = toNumber(item.statistics?.viewCount)
    const videoCount = toNumber(item.statistics?.videoCount)
    const snippet = item.snippet ?? {}
    const rawCustomUrl =
      typeof snippet.customUrl === 'string' && snippet.customUrl.trim()
        ? snippet.customUrl.trim()
        : null
    const normalizedHandle = rawCustomUrl
      ? rawCustomUrl.startsWith('@')
        ? rawCustomUrl
        : `@${rawCustomUrl}`
      : handle
    const channelUrl = normalizedHandle
      ? `https://www.youtube.com/${normalizedHandle}`
      : `https://www.youtube.com/channel/${youtubeChannelId}`
    const thumbnailUrl =
      snippet.thumbnails?.high?.url ??
      snippet.thumbnails?.medium?.url ??
      snippet.thumbnails?.default?.url ??
      (typeof channel.thumbnail_url === 'string' ? channel.thumbnail_url : null)
    const now = new Date().toISOString()

    const { error: updateChannelError } = await auth.client
      .from('channels')
      .update({
        youtube_channel_id: youtubeChannelId,
        title: typeof snippet.title === 'string' && snippet.title.trim() ? snippet.title.trim() : channel.title,
        handle: normalizedHandle,
        url: channelUrl,
        description:
          typeof snippet.description === 'string' && snippet.description.trim()
            ? snippet.description.trim()
            : channel.description,
        thumbnail_url: thumbnailUrl,
        updated_at: now,
      })
      .eq('id', channelId)
    if (updateChannelError) {
      throw new HttpError('Não foi possível atualizar os dados públicos do canal.', 500)
    }

    // Vídeos recentes a partir da playlist de uploads (dados públicos)
    let videos: Array<Record<string, unknown>> = []
    const uploadsPlaylistId = item.contentDetails?.relatedPlaylists?.uploads ?? null
    if (uploadsPlaylistId) {
      const playlistResponse = await youtubeApi<YouTubePlaylistItemsResponse>('playlistItems', {
        part: 'snippet,contentDetails',
        playlistId: uploadsPlaylistId,
        maxResults: '20',
      })
      const videoIds: string[] = []
      for (const playlistItem of playlistResponse.items ?? []) {
        const id =
          playlistItem.contentDetails?.videoId ?? playlistItem.snippet?.resourceId?.videoId ?? null
        if (id && !videoIds.includes(id)) videoIds.push(id)
      }
      if (videoIds.length > 0) {
        const videosResponse = await youtubeApi<YouTubeVideoListResponse>('videos', {
          part: 'snippet,statistics,contentDetails',
          id: videoIds.join(','),
          maxResults: String(videoIds.length),
        })
        const videoById = new Map(
          (videosResponse.items ?? []).map((video) => [video.id, video] as const),
        )
        videos = videoIds
          .map((id) => videoById.get(id))
          .filter((video): video is NonNullable<typeof video> => Boolean(video))
          .map((video) => {
            const videoSnippet = video.snippet ?? {}
            const vSnippet = videoSnippet as typeof videoSnippet & { channelId?: string }
            return {
              video_id: video.id,
              title: typeof videoSnippet.title === 'string' ? videoSnippet.title : video.id,
              url: `https://www.youtube.com/watch?v=${video.id}`,
              channel_id: youtubeChannelId,
              channel_title:
                typeof videoSnippet.channelTitle === 'string'
                  ? videoSnippet.channelTitle
                  : (snippet.title ?? ''),
              published_at: typeof videoSnippet.publishedAt === 'string' ? videoSnippet.publishedAt : null,
              thumbnail_url:
                videoSnippet.thumbnails?.high?.url ??
                videoSnippet.thumbnails?.medium?.url ??
                videoSnippet.thumbnails?.default?.url ??
                null,
              view_count: toNumber(video.statistics?.viewCount),
              like_count: toNumber(video.statistics?.likeCount),
              comment_count: toNumber(video.statistics?.commentCount),
              duration_seconds: parseDurationSeconds(video.contentDetails?.duration),
              description:
                typeof videoSnippet.description === 'string'
                  ? videoSnippet.description.slice(0, 600)
                  : null,
              source: 'youtube_data_api_v3',
              _channelId: vSnippet.channelId ?? youtubeChannelId,
            }
          })
      }
    }

    // Critérios transparentes de outlier (mesma lógica do Radar)
    const viewsList = videos
      .map((video) => video.view_count)
      .filter((value): value is number => typeof value === 'number')
    const evaluatedVideos = videos.map((video) => {
      const views = typeof video.view_count === 'number' ? video.view_count : null
      const siblings = videos.filter(
        (other) =>
          other.video_id !== video.video_id && typeof other.view_count === 'number',
      )
      const siblingViews = siblings
        .map((other) => other.view_count)
        .filter((value): value is number => typeof value === 'number')
      const baseline =
        viewsList.length >= 2 && siblingViews.length >= 1 ? median(siblingViews) : null
      const viewsPerSubscriber =
        views !== null && subscriberCount !== null && subscriberCount > 0
          ? round2(views / subscriberCount)
          : null
      const performanceVsChannel =
        views !== null && baseline !== null && baseline > 0 ? round2(views / baseline) : null
      const reasons: string[] = []
      if (views !== null && views >= MIN_VIEWS) {
        if (viewsPerSubscriber !== null && viewsPerSubscriber >= MIN_VIEWS_PER_SUB) {
          reasons.push(
            `views/inscritos = ${viewsPerSubscriber.toLocaleString('pt-BR')}× (≥ ${MIN_VIEWS_PER_SUB}×)`,
          )
        }
        if (performanceVsChannel !== null && performanceVsChannel >= MIN_MEDIAN_MULTIPLIER) {
          reasons.push(
            `${performanceVsChannel.toLocaleString('pt-BR')}× a mediana dos outros vídeos do canal na amostra (≥ ${MIN_MEDIAN_MULTIPLIER}×)`,
          )
        }
      }
      const { _channelId, ...cleanVideo } = video
      void _channelId
      return {
        ...cleanVideo,
        views_per_subscriber: viewsPerSubscriber,
        performance_vs_channel_sample: performanceVsChannel,
        outlier: reasons.length > 0,
        outlier_reasons: reasons,
        is_small_channel: subscriberCount !== null && subscriberCount <= SMALL_CHANNEL_MAX_SUBS,
      }
    })
    evaluatedVideos.sort((a, b) => {
      const aOutlier = a.outlier === true ? 1 : 0
      const bOutlier = b.outlier === true ? 1 : 0
      if (aOutlier !== bOutlier) return bOutlier - aOutlier
      return ((b.view_count as number | null) ?? -1) - ((a.view_count as number | null) ?? -1)
    })
    const popularVideos = [...evaluatedVideos]
      .sort(
        (a, b) =>
          ((b.view_count as number | null) ?? -1) - ((a.view_count as number | null) ?? -1),
      )
      .slice(0, 5)
    const recentVideos = [...evaluatedVideos].sort((a, b) => {
      const aTime = typeof a.published_at === 'string' ? Date.parse(a.published_at) : 0
      const bTime = typeof b.published_at === 'string' ? Date.parse(b.published_at) : 0
      return bTime - aTime
    })

    // Métricas privadas: SOMENTE canal próprio conectado via OAuth
    let privateAnalytics: Record<string, unknown>
    if (!isOwned) {
      privateAnalytics = {
        available: false,
        reason: 'Canal concorrente: apenas dados públicos da YouTube Data API v3 são coletados.',
        source: 'none',
      }
    } else {
      const { data: config } = await auth.client
        .from('integration_configs')
        .select('settings')
        .eq('provider', 'youtube_analytics')
        .maybeSingle()
      const settings = (config?.settings ?? {}) as Record<string, unknown>
      const connectedChannelId =
        typeof settings.channel_id === 'string' ? settings.channel_id : null
      if (settings.connected !== true || !connectedChannelId) {
        privateAnalytics = {
          available: false,
          reason:
            'Canal próprio sem YouTube Analytics conectado. Use "Conectar meu canal do YouTube" em Integrações.',
          source: 'none',
        }
      } else if (connectedChannelId !== youtubeChannelId) {
        privateAnalytics = {
          available: false,
          reason: 'A conta OAuth conectada pertence a outro canal próprio.',
          source: 'none',
        }
      } else {
        const admin = getAdminClientOrNull()
        if (!admin) {
          privateAnalytics = {
            available: false,
            reason: 'Armazenamento seguro do servidor indisponível.',
            source: 'none',
          }
        } else {
          const check = await runYouTubeAnalyticsCheck(admin, auth.user.id)
          if (check.status === 'ok') {
            const details = (check.details ?? {}) as Record<string, unknown>
            privateAnalytics = {
              available: true,
              source: 'youtube_analytics_oauth',
              views: details.views ?? null,
              estimated_minutes_watched: details.estimatedMinutesWatched ?? null,
              period_start: details.startDate ?? null,
              period_end: details.endDate ?? null,
              rows: details.rowCount ?? null,
              checked_at: now,
            }
          } else {
            privateAnalytics = {
              available: false,
              reason: check.message,
              source: 'youtube_analytics_oauth',
              checked_at: now,
            }
          }
        }
      }
    }

    // Garante monitor (canal único) para armazenar snapshots
    let monitorId: string | null = null
    const { data: existingMonitor } = await auth.client
      .from('channel_monitors')
      .select('id')
      .eq('channel_id', channelId)
      .maybeSingle()
    if (existingMonitor?.id) {
      monitorId = existingMonitor.id as string
    } else {
      const { data: createdMonitor, error: monitorError } = await auth.client
        .from('channel_monitors')
        .insert({
          user_id: auth.user.id,
          channel_id: channelId,
          frequency: 'manual',
          is_active: true,
        })
        .select('id')
        .single()
      if (monitorError || !createdMonitor) {
        throw new HttpError('Não foi possível criar o monitor do canal.', 500)
      }
      monitorId = createdMonitor.id as string
    }

    const metrics = {
      subscriber_count: subscriberCount,
      hidden_subscriber_count: hiddenSubscribers,
      view_count: viewCount,
      video_count: videoCount,
      recent_videos_collected: evaluatedVideos.length,
      outliers_count: evaluatedVideos.filter((video) => video.outlier === true).length,
      private_analytics: privateAnalytics,
      source: 'youtube_data_api_v3',
    }
    const rawData = {
      channel: {
        id: youtubeChannelId,
        title: typeof snippet.title === 'string' ? snippet.title : (channel.title as string),
        handle: normalizedHandle,
        url: channelUrl,
        description: typeof snippet.description === 'string' ? snippet.description : null,
        thumbnail_url: thumbnailUrl,
      },
      criteria: {
        min_views: MIN_VIEWS,
        min_views_per_subscriber: MIN_VIEWS_PER_SUB,
        min_multiplier_vs_channel_sample: MIN_MEDIAN_MULTIPLIER,
        small_channel_max_subscribers: SMALL_CHANNEL_MAX_SUBS,
        description:
          'Vídeo fora da curva: pelo menos 5.000 visualizações e views/inscritos ≥ 3× (inscritos públicos) ou ≥ 2× a mediana dos outros vídeos do canal na amostra.',
      },
      videos: evaluatedVideos,
      recent_videos: recentVideos,
      popular_videos: popularVideos,
      collected_at: now,
    }

    const { data: snapshot, error: snapshotError } = await auth.client
      .from('channel_snapshots')
      .insert({
        user_id: auth.user.id,
        monitor_id: monitorId,
        captured_at: now,
        metrics,
        raw_data: rawData,
      })
      .select('*')
      .single()
    if (snapshotError || !snapshot) {
      throw new HttpError('Não foi possível salvar o snapshot do canal.', 500)
    }

    await auth.client
      .from('channel_monitors')
      .update({ last_checked_at: now, updated_at: now })
      .eq('id', monitorId)

    // Mantém histórico normalizado por vídeo para cálculo de VPH/crescimento.
    await seedVideoMonitoring(
      auth.client,
      auth.user.id,
      null,
      evaluatedVideos.map((rawVideo) => {
        const video = rawVideo as Record<string, unknown>
        return {
          video_id: String(video.video_id),
          channel_id: youtubeChannelId,
          channel_title: typeof snippet.title === 'string' ? snippet.title : (channel.title as string),
          title: typeof video.title === 'string' ? video.title : null,
          thumbnail_url: typeof video.thumbnail_url === 'string' ? video.thumbnail_url : null,
          published_at: typeof video.published_at === 'string' ? video.published_at : null,
          duration_seconds: typeof video.duration_seconds === 'number' ? video.duration_seconds : null,
          view_count: typeof video.view_count === 'number' ? video.view_count : null,
          like_count: typeof video.like_count === 'number' ? video.like_count : null,
          comment_count: typeof video.comment_count === 'number' ? video.comment_count : null,
          subscriber_count: subscriberCount,
        }
      }),
    )

    await logOperation(auth.client, {
      userId: auth.user.id,
      action: 'channel.synced',
      entityType: 'channel',
      entityId: channelId,
      status: 'success',
      detail: {
        is_owned: isOwned,
        videos: evaluatedVideos.length,
        outliers: metrics.outliers_count,
        private_analytics: privateAnalytics.available === true,
      },
    })

    return jsonResponse({ snapshot })
  } catch (error) {
    if (error instanceof HttpError) {
      return errorResponse(error.message, error.status, error.details)
    }
    console.error('channel-sync: erro inesperado', sanitizeErrorMessage(error))
    if (client && userId && channelIdForLog) {
      await logOperation(client, {
        userId,
        action: 'channel.sync_failed',
        entityType: 'channel',
        entityId: channelIdForLog,
        status: 'error',
        detail: { error: sanitizeErrorMessage(error).slice(0, 300) },
      })
    }
    return errorResponse('Erro interno ao coletar dados do canal.', 500)
  }
})
