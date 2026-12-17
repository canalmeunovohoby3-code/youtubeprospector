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
import { youtubeApi } from '../_shared/youtube.ts'

type YouTubeChannelListResponse = {
  items?: Array<{
    id: string
    snippet?: {
      title?: string
      description?: string
      customUrl?: string
      thumbnails?: {
        high?: { url?: string }
        medium?: { url?: string }
        default?: { url?: string }
      }
    }
    statistics?: {
      hiddenSubscriberCount?: boolean
      subscriberCount?: string
      videoCount?: string
      viewCount?: string
    }
    contentDetails?: {
      relatedPlaylists?: { uploads?: string }
    }
  }>
}

type YouTubeSearchListResponse = {
  nextPageToken?: string
  items?: Array<{ id?: { videoId?: string } }>
}

type YouTubeVideoListResponse = {
  items?: Array<{
    id: string
    snippet?: {
      title?: string
      channelId?: string
      channelTitle?: string
      publishedAt?: string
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
  }>
}

function toNumberOrNull(value: unknown): number | null {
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

const ALLOWED_ORDERS = new Set(['relevance', 'date', 'viewCount', 'rating'])

Deno.serve(async (req) => {
  const preflight = handleOptions(req)
  if (preflight) return preflight
  if (req.method !== 'POST') return methodNotAllowed()

  let userId: string | null = null
  let client: SupabaseClient | null = null
  let action = 'unknown'
  let logDetail: Record<string, unknown> = {}
  const startedAt = Date.now()

  try {
    const auth = await requireUser(req)
    userId = auth.user.id
    client = auth.client

    const body = await readJsonBody(req)
    action = typeof body.action === 'string' ? body.action.trim() : ''

    if (action === 'channel') {
      const channelId = typeof body.id === 'string' ? body.id.trim() : ''
      const rawHandle = typeof body.handle === 'string' ? body.handle.trim() : ''

      if (!channelId && !rawHandle) {
        throw new HttpError('Informe "id" ou "handle" para consultar um canal.', 400)
      }

      const params: Record<string, string> = {
        part: 'snippet,statistics,contentDetails',
      }
      if (channelId) {
        params.id = channelId
      } else {
        params.forHandle = rawHandle.startsWith('@') ? rawHandle : `@${rawHandle}`
      }

      logDetail = { channelId: channelId || null, handle: rawHandle || null }
      const response = await youtubeApi<YouTubeChannelListResponse>('channels', params)
      const item = response.items?.[0]

      const channel = item
        ? {
            id: item.id,
            title: item.snippet?.title ?? '',
            handle: item.snippet?.customUrl ?? null,
            description: item.snippet?.description ?? '',
            thumbnailUrl:
              item.snippet?.thumbnails?.high?.url ??
              item.snippet?.thumbnails?.medium?.url ??
              item.snippet?.thumbnails?.default?.url ??
              null,
            subscriberCount: item.statistics?.hiddenSubscriberCount
              ? null
              : toNumberOrNull(item.statistics?.subscriberCount),
            videoCount: toNumberOrNull(item.statistics?.videoCount),
            viewCount: toNumberOrNull(item.statistics?.viewCount),
            uploadsPlaylistId: item.contentDetails?.relatedPlaylists?.uploads ?? null,
          }
        : null

      await logOperation(client, {
        userId: auth.user.id,
        action: 'youtube.channel_lookup',
        entityType: 'integration',
        status: 'success',
        detail: { ...logDetail, found: Boolean(channel), duration_ms: Date.now() - startedAt },
      })

      return jsonResponse({ channel })
    }

    if (action === 'search_videos') {
      const query = typeof body.query === 'string' ? body.query.trim() : ''
      if (!query) throw new HttpError('O campo "query" é obrigatório.', 400)
      if (query.length > 200) throw new HttpError('A consulta excede o limite de 200 caracteres.', 400)

      const rawMax = typeof body.maxResults === 'number' ? body.maxResults : 10
      const maxResults = Math.min(25, Math.max(1, Math.round(rawMax)))

      const rawOrder = typeof body.order === 'string' ? body.order : 'relevance'
      if (!ALLOWED_ORDERS.has(rawOrder)) {
        throw new HttpError('Ordem inválida. Use relevance, date, viewCount ou rating.', 400)
      }

      const searchParams: Record<string, string> = {
        part: 'snippet',
        type: 'video',
        q: query,
        maxResults: String(maxResults),
        order: rawOrder,
      }

      if (typeof body.publishedAfter === 'string' && body.publishedAfter.trim()) {
        const parsed = new Date(body.publishedAfter)
        if (Number.isNaN(parsed.getTime())) {
          throw new HttpError('O campo "publishedAfter" deve ser uma data ISO válida.', 400)
        }
        searchParams.publishedAfter = parsed.toISOString()
      }

      logDetail = { query, maxResults, order: rawOrder }
      const searchResponse = await youtubeApi<YouTubeSearchListResponse>('search', searchParams)
      const videoIds = (searchResponse.items ?? [])
        .map((item) => item.id?.videoId)
        .filter((id): id is string => Boolean(id))

      if (videoIds.length === 0) {
        await logOperation(client, {
          userId: auth.user.id,
          action: 'youtube.search_videos',
          entityType: 'integration',
          status: 'success',
          detail: { ...logDetail, results: 0, duration_ms: Date.now() - startedAt },
        })
        return jsonResponse({ videos: [], nextPageToken: null })
      }

      const videosResponse = await youtubeApi<YouTubeVideoListResponse>('videos', {
        part: 'snippet,statistics,contentDetails',
        id: videoIds.join(','),
        maxResults: String(videoIds.length),
      })

      const videoById = new Map(
        (videosResponse.items ?? []).map((video) => [video.id, video] as const),
      )

      const videos = videoIds
        .map((videoId) => {
          const video = videoById.get(videoId)
          if (!video) return null
          return {
            videoId,
            title: video.snippet?.title ?? '',
            channelId: video.snippet?.channelId ?? '',
            channelTitle: video.snippet?.channelTitle ?? '',
            publishedAt: video.snippet?.publishedAt ?? '',
            thumbnailUrl:
              video.snippet?.thumbnails?.high?.url ??
              video.snippet?.thumbnails?.medium?.url ??
              video.snippet?.thumbnails?.default?.url ??
              null,
            viewCount: toNumberOrNull(video.statistics?.viewCount),
            likeCount: toNumberOrNull(video.statistics?.likeCount),
            commentCount: toNumberOrNull(video.statistics?.commentCount),
            durationSeconds: parseDurationSeconds(video.contentDetails?.duration),
            tags: video.snippet?.tags ?? [],
          }
        })
        .filter((video): video is NonNullable<typeof video> => video !== null)

      await logOperation(client, {
        userId: auth.user.id,
        action: 'youtube.search_videos',
        entityType: 'integration',
        status: 'success',
        detail: { ...logDetail, results: videos.length, duration_ms: Date.now() - startedAt },
      })

      return jsonResponse({
        videos,
        nextPageToken: searchResponse.nextPageToken ?? null,
      })
    }

    throw new HttpError('Ação inválida. Use "channel" ou "search_videos".', 400)
  } catch (error) {
    if (client && userId) {
      await logOperation(client, {
        userId,
        action: `youtube.${action}`,
        entityType: 'integration',
        status: 'error',
        detail: {
          ...logDetail,
          duration_ms: Date.now() - startedAt,
          error: sanitizeErrorMessage(error).slice(0, 500),
        },
      })
    }
    if (error instanceof HttpError) {
      return errorResponse(error.message, error.status, error.details)
    }
    console.error('youtube-proxy: erro inesperado', error)
    return errorResponse('Erro interno no proxy da YouTube Data API.', 500)
  }
})
