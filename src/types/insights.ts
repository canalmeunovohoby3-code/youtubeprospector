import type { ChannelSnapshot } from '@/types/domain'

export type InsightVideo = {
  video_id: string
  title: string
  url: string
  channel_title: string
  published_at: string | null
  thumbnail_url: string | null
  view_count: number | null
  like_count: number | null
  comment_count: number | null
  duration_seconds: number | null
  views_per_subscriber: number | null
  performance_vs_channel_sample: number | null
  outlier: boolean
  outlier_reasons: string[]
  is_small_channel: boolean
}

export type PrivateAnalytics = {
  available: boolean
  source?: string
  reason?: string
  views?: number | null
  estimated_minutes_watched?: number | null
  period_start?: string | null
  period_end?: string | null
  checked_at?: string | null
}

export type SnapshotMetrics = {
  subscriber_count: number | null
  hidden_subscriber_count: boolean
  view_count: number | null
  video_count: number | null
  recent_videos_collected: number
  outliers_count: number
  private_analytics?: PrivateAnalytics
  source?: string
}

export type SnapshotData = {
  metrics: SnapshotMetrics
  videos: InsightVideo[]
  recent_videos: InsightVideo[]
  popular_videos: InsightVideo[]
  criteria: { description?: string }
  channel: { title?: string; handle?: string | null; url?: string | null; thumbnail_url?: string | null } | null
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function text(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function strList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : []
}

function parseInsightVideo(value: unknown): InsightVideo | null {
  if (!isObject(value)) return null
  const id = text(value.video_id)
  const title = text(value.title)
  if (!id || !title) return null
  return {
    video_id: id,
    title,
    url: text(value.url) ?? `https://www.youtube.com/watch?v=${id}`,
    channel_title: text(value.channel_title) ?? '',
    published_at: text(value.published_at),
    thumbnail_url: text(value.thumbnail_url),
    view_count: num(value.view_count),
    like_count: num(value.like_count),
    comment_count: num(value.comment_count),
    duration_seconds: num(value.duration_seconds),
    views_per_subscriber: num(value.views_per_subscriber),
    performance_vs_channel_sample: num(value.performance_vs_channel_sample),
    outlier: value.outlier === true,
    outlier_reasons: strList(value.outlier_reasons),
    is_small_channel: value.is_small_channel === true,
  }
}

function parseVideoList(value: unknown): InsightVideo[] {
  if (!Array.isArray(value)) return []
  return value
    .map(parseInsightVideo)
    .filter((video): video is InsightVideo => video !== null)
}

export function parseSnapshot(snapshot: ChannelSnapshot): SnapshotData {
  const metricsRaw = isObject(snapshot.metrics) ? snapshot.metrics : {}
  const raw = isObject(snapshot.raw_data) ? snapshot.raw_data : {}
  const privateRaw = isObject(metricsRaw.private_analytics)
    ? metricsRaw.private_analytics
    : {}
  const videos = parseVideoList(raw.videos)
  const recent = parseVideoList(raw.recent_videos)
  const popular = parseVideoList(raw.popular_videos)
  const criteria = isObject(raw.criteria) ? raw.criteria : {}
  const channelRaw = isObject(raw.channel) ? raw.channel : null
  return {
    metrics: {
      subscriber_count: num(metricsRaw.subscriber_count),
      hidden_subscriber_count: metricsRaw.hidden_subscriber_count === true,
      view_count: num(metricsRaw.view_count),
      video_count: num(metricsRaw.video_count),
      recent_videos_collected: num(metricsRaw.recent_videos_collected) ?? videos.length,
      outliers_count: num(metricsRaw.outliers_count) ?? videos.filter((video) => video.outlier).length,
      source: text(metricsRaw.source) ?? undefined,
      private_analytics: {
        available: privateRaw.available === true,
        source: text(privateRaw.source) ?? undefined,
        reason: text(privateRaw.reason) ?? undefined,
        views: num(privateRaw.views),
        estimated_minutes_watched: num(privateRaw.estimated_minutes_watched),
        period_start: text(privateRaw.period_start),
        period_end: text(privateRaw.period_end),
        checked_at: text(privateRaw.checked_at),
      },
    },
    videos,
    recent_videos: recent.length > 0 ? recent : videos,
    popular_videos: popular.length > 0 ? popular : videos.slice(0, 5),
    criteria: { description: text(criteria.description) ?? undefined },
    channel: channelRaw
      ? {
          title: text(channelRaw.title) ?? undefined,
          handle: text(channelRaw.handle),
          url: text(channelRaw.url),
          thumbnail_url: text(channelRaw.thumbnail_url),
        }
      : null,
  }
}
