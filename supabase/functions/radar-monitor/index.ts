import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'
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
import { getAdminClientOrNull } from '../_shared/secrets.ts'
import { parseYoutubeDuration } from '../_shared/channelIntelligence.ts'
import { youtubeApi } from '../_shared/youtube.ts'

type MonitorRow = {
  id: string
  user_id: string
  channel_id: string
  channel_title: string | null
  youtube_video_id: string
  video_title: string | null
  thumbnail_url: string | null
  published_at: string | null
  duration_seconds: number | null
  status: string
  next_check_at: string | null
  error_count: number | null
}

type YouTubeVideoItem = {
  id?: string
  snippet?: {
    title?: string
    channelId?: string
    channelTitle?: string
    publishedAt?: string
    thumbnails?: { high?: { url?: string }; medium?: { url?: string }; default?: { url?: string } }
  }
  statistics?: {
    viewCount?: string
    likeCount?: string
    commentCount?: string
  }
  contentDetails?: { duration?: string }
}

type YouTubeChannelItem = {
  id?: string
  statistics?: { hiddenSubscriberCount?: boolean; subscriberCount?: string }
}

const HOT_DAYS = Number(Deno.env.get('RADAR_MONITOR_HOT_DAYS') ?? '14')
const HOT_HOURS = Number(Deno.env.get('RADAR_MONITOR_HOT_HOURS') ?? '3')
const COLD_HOURS = Number(Deno.env.get('RADAR_MONITOR_COLD_HOURS') ?? '24')
const COMPLETE_DAYS = Number(Deno.env.get('RADAR_MONITOR_COMPLETE_DAYS') ?? '90')
const MAX_VIDEOS = Number(Deno.env.get('RADAR_MONITOR_MAX_VIDEOS') ?? '200')
const BATCH_SIZE = 50

function numberOrNull(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null
  const num = Number(value)
  return Number.isFinite(num) ? num : null
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = []
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size))
  }
  return chunks
}

async function sleep(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms))
}

async function retry<T>(fn: () => Promise<T>, attempts = 2): Promise<T> {
  let lastError: unknown
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await fn()
    } catch (error) {
      lastError = error
      if (attempt < attempts - 1) await sleep(500 * 2 ** attempt)
    }
  }
  throw lastError
}

function nextSchedule(publishedAt: string | null, now: Date): { nextCheckAt: string | null; status: 'active' | 'completed' } {
  if (!publishedAt) {
    return { nextCheckAt: new Date(now.getTime() + COLD_HOURS * 3600000).toISOString(), status: 'active' }
  }
  const ageDays = (now.getTime() - new Date(publishedAt).getTime()) / 86400000
  if (!Number.isFinite(ageDays) || ageDays > COMPLETE_DAYS) {
    return { nextCheckAt: null, status: 'completed' }
  }
  const hours = ageDays <= HOT_DAYS ? HOT_HOURS : COLD_HOURS
  return {
    nextCheckAt: new Date(now.getTime() + hours * 3600000).toISOString(),
    status: 'active',
  }
}

function backoffSchedule(errorCount: number, now: Date): { nextCheckAt: string; status: 'active' | 'error' } {
  const nextCount = Math.max(1, errorCount)
  if (nextCount >= 5) {
    return { nextCheckAt: new Date(now.getTime() + 6 * 3600000).toISOString(), status: 'error' }
  }
  const minutes = Math.min(360, 15 * 2 ** (nextCount - 1))
  return {
    nextCheckAt: new Date(now.getTime() + minutes * 60000).toISOString(),
    status: 'active',
  }
}

async function insertSnapshots(
  admin: SupabaseClient,
  rows: Array<Record<string, unknown>>,
): Promise<{ inserted: number; error: string | null }> {
  let inserted = 0
  for (const batch of chunk(rows, 200)) {
    const { error } = await admin
      .from('video_snapshots')
      .upsert(batch, { onConflict: 'video_monitor_id,captured_at', ignoreDuplicates: true })
    if (error) return { inserted, error: error.message }
    inserted += batch.length
  }
  return { inserted, error: null }
}

Deno.serve(async (req) => {
  const preflight = handleOptions(req)
  if (preflight) return preflight
  if (req.method !== 'POST') return methodNotAllowed()

  const expectedSecret = Deno.env.get('RADAR_MONITOR_SECRET')
  if (!expectedSecret) {
    return errorResponse(
      'RADAR_MONITOR_SECRET não configurado no projeto. Configure o secret antes de agendar o monitoramento.',
      503,
    )
  }
  const headerSecret = req.headers.get('x-cron-secret') ?? ''
  if (!headerSecret || headerSecret !== expectedSecret) {
    return errorResponse('Não autorizado.', 401)
  }

  const admin = getAdminClientOrNull()
  if (!admin) return errorResponse('Service role indisponível no ambiente da função.', 503)

  const startedAt = Date.now()
  try {
    const body = await readJsonBody(req)
    const requestedLimit = numberOrNull(body.limit)
    const limit = Math.max(1, Math.min(MAX_VIDEOS, requestedLimit ? Math.round(requestedLimit) : MAX_VIDEOS))
    const now = new Date()
    const nowIso = now.toISOString()

    const { data: monitorsData, error: monitorsError } = await admin
      .from('video_monitors')
      .select('*')
      .eq('status', 'active')
      .order('next_check_at', { ascending: true, nullsFirst: true })
      .limit(limit * 3)
    if (monitorsError) throw new HttpError('Não foi possível carregar os monitores de vídeo.', 500)
    const dueMonitors = ((monitorsData ?? []) as MonitorRow[])
      .filter((monitor) => !monitor.next_check_at || monitor.next_check_at <= nowIso)
      .slice(0, limit)

    if (dueMonitors.length === 0) {
      return jsonResponse({
        processed: 0,
        due_monitors: 0,
        snapshots_inserted: 0,
        errors: [],
        youtube_calls: 0,
        estimated_quota_units: 0,
        duration_ms: Date.now() - startedAt,
      })
    }

    const uniqueVideoIds = Array.from(new Set(dueMonitors.map((monitor) => monitor.youtube_video_id)))
    const videoById = new Map<string, YouTubeVideoItem>()
    const channelSubscribers = new Map<string, number | null>()
    const batchErrors = new Map<string, string>()
    let youtubeCalls = 0

    for (const batchIds of chunk(uniqueVideoIds, BATCH_SIZE)) {
      try {
        const response = await retry(() =>
          youtubeApi<{ items?: YouTubeVideoItem[] }>('videos', {
            part: 'snippet,statistics,contentDetails',
            id: batchIds.join(','),
            maxResults: String(batchIds.length),
          }),
        )
        youtubeCalls += 1
        for (const item of response.items ?? []) {
          if (typeof item.id === 'string' && item.id) videoById.set(item.id, item)
        }
      } catch (error) {
        const message = sanitizeErrorMessage(error).slice(0, 240)
        for (const id of batchIds) batchErrors.set(id, `Falha ao consultar vídeo: ${message}`)
      }
    }

    const channelIds = Array.from(
      new Set(
        Array.from(videoById.values())
          .map((video) => video.snippet?.channelId ?? null)
          .filter((id): id is string => typeof id === 'string' && id.length > 0),
      ),
    )
    for (const batchIds of chunk(channelIds, BATCH_SIZE)) {
      try {
        const response = await retry(() =>
          youtubeApi<{ items?: YouTubeChannelItem[] }>('channels', {
            part: 'statistics',
            id: batchIds.join(','),
            maxResults: String(batchIds.length),
          }),
        )
        youtubeCalls += 1
        for (const channel of response.items ?? []) {
          if (typeof channel.id !== 'string') continue
          const hidden = channel.statistics?.hiddenSubscriberCount === true
          channelSubscribers.set(
            channel.id,
            hidden ? null : numberOrNull(channel.statistics?.subscriberCount),
          )
        }
      } catch (error) {
        const message = sanitizeErrorMessage(error).slice(0, 160)
        console.warn('radar-monitor: falha ao obter inscritos dos canais', message)
      }
    }

    const snapshotRows: Array<Record<string, unknown>> = []
    const monitorUpdates: Array<{ monitor: MonitorRow; patch: Record<string, unknown> }> = []
    const monitorErrors: Array<{ monitor: MonitorRow; message: string }> = []

    for (const monitor of dueMonitors) {
      const video = videoById.get(monitor.youtube_video_id)
      if (!video) {
        const message =
          batchErrors.get(monitor.youtube_video_id) ??
          'Vídeo não retornado pela YouTube Data API (removido, privado ou indisponível).'
        const errorCount = (monitor.error_count ?? 0) + 1
        const schedule = backoffSchedule(errorCount, now)
        monitorUpdates.push({
          monitor,
          patch: {
            status: schedule.status,
            next_check_at: schedule.nextCheckAt,
            last_checked_at: nowIso,
            last_error: message.slice(0, 400),
            error_count: errorCount,
            updated_at: nowIso,
          },
        })
        monitorErrors.push({ monitor, message })
        continue
      }
      const snippet = video.snippet ?? {}
      const stats = video.statistics ?? {}
      const channelId =
        (typeof snippet.channelId === 'string' && snippet.channelId) || monitor.channel_id
      const subscribers = channelSubscribers.get(channelId) ?? null
      const title =
        typeof snippet.title === 'string' && snippet.title.trim()
          ? snippet.title.trim()
          : monitor.video_title
      const publishedAt =
        typeof snippet.publishedAt === 'string' && snippet.publishedAt
          ? snippet.publishedAt
          : monitor.published_at
      const thumbnail =
        snippet.thumbnails?.high?.url ??
        snippet.thumbnails?.medium?.url ??
        snippet.thumbnails?.default?.url ??
        monitor.thumbnail_url
      const durationSeconds = parseYoutubeDuration(video.contentDetails?.duration)
      const schedule = nextSchedule(publishedAt, now)
      snapshotRows.push({
        video_monitor_id: monitor.id,
        user_id: monitor.user_id,
        youtube_video_id: monitor.youtube_video_id,
        views: numberOrNull(stats.viewCount),
        likes: numberOrNull(stats.likeCount),
        comments: numberOrNull(stats.commentCount),
        channel_subscribers: subscribers,
        captured_at: nowIso,
        raw_data: {
          title,
          channel_title: snippet.channelTitle ?? monitor.channel_title,
          published_at: publishedAt,
          duration_seconds: durationSeconds,
          thumbnail_url: thumbnail,
          source: 'youtube_data_api_v3',
        },
      })
      monitorUpdates.push({
        monitor,
        patch: {
          status: schedule.status,
          next_check_at: schedule.nextCheckAt,
          last_checked_at: nowIso,
          last_error: null,
          error_count: 0,
          video_title: title,
          channel_title: snippet.channelTitle ?? monitor.channel_title,
          thumbnail_url: thumbnail,
          published_at: publishedAt,
          duration_seconds: durationSeconds,
          updated_at: nowIso,
        },
      })
    }

    let snapshotsInserted = 0
    let snapshotError: string | null = null
    if (snapshotRows.length > 0) {
      const result = await insertSnapshots(admin, snapshotRows)
      snapshotsInserted = result.inserted
      snapshotError = result.error
    }

    for (const { monitor, patch } of monitorUpdates) {
      const { error } = await admin.from('video_monitors').update(patch).eq('id', monitor.id)
      if (error) {
        monitorErrors.push({ monitor, message: `Falha ao atualizar monitor: ${error.message}` })
      }
    }

    // Registra resumo por usuário nos logs (sem dados sensíveis).
    const userIds = Array.from(new Set(dueMonitors.map((monitor) => monitor.user_id)))
    await Promise.all(
      userIds.map(async (userId) => {
        try {
          await logOperation(admin, {
            userId,
            action: 'radar.monitor_run',
            entityType: 'video_monitor',
            status: monitorErrors.length > 0 ? 'error' : 'success',
            detail: {
              due_monitors: dueMonitors.length,
              snapshots_inserted: snapshotsInserted,
              errors: monitorErrors.length,
              youtube_calls: youtubeCalls,
              estimated_quota_units: youtubeCalls,
            },
          })
        } catch {
          /* log é complementar */
        }
      }),
    )

    return jsonResponse({
      processed: dueMonitors.length,
      due_monitors: dueMonitors.length,
      snapshots_inserted: snapshotsInserted,
      snapshot_error: snapshotError,
      errors: monitorErrors.slice(0, 20).map((item) => ({
        monitor_id: item.monitor.id,
        video_id: item.monitor.youtube_video_id,
        error: item.message.slice(0, 220),
      })),
      errors_count: monitorErrors.length,
      youtube_calls: youtubeCalls,
      estimated_quota_units: youtubeCalls,
      duration_ms: Date.now() - startedAt,
    })
  } catch (error) {
    console.error('radar-monitor: erro inesperado', sanitizeErrorMessage(error))
    return errorResponse('Erro interno no monitoramento de vídeos.', 500)
  }
})
