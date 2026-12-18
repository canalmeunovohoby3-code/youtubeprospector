import type { ResearchRun } from '@/types/domain'
import type { RadarKind } from '@/types/radar'
import { invokeEdgeFunction } from './edge'

export async function runMarketRadar(input: {
  query?: string
  kind: RadarKind
  channel_id?: string | null
  video_format?: 'long' | 'short' | 'any'
  period_days?: number | null
  channel_size?: string | null
  min_views?: number | null
  max_views?: number | null
  min_vsr?: number | null
  min_outlier_multiplier?: number | null
  require_confident_baseline?: boolean
  min_subscribers?: number | null
  max_subscribers?: number | null
}): Promise<{ run: ResearchRun }> {
  const body: Record<string, unknown> = { kind: input.kind }
  if (input.query?.trim()) body.query = input.query.trim()
  if (input.channel_id) body.channel_id = input.channel_id
  if (input.video_format) body.video_format = input.video_format
  if (input.period_days) body.period_days = input.period_days
  if (input.channel_size && input.channel_size !== 'all') body.channel_size = input.channel_size
  if (input.min_views !== null && input.min_views !== undefined) body.min_views = input.min_views
  if (input.max_views !== null && input.max_views !== undefined) body.max_views = input.max_views
  if (input.min_vsr !== null && input.min_vsr !== undefined) body.min_vsr = input.min_vsr
  if (input.min_outlier_multiplier !== null && input.min_outlier_multiplier !== undefined) {
    body.min_outlier_multiplier = input.min_outlier_multiplier
  }
  if (input.require_confident_baseline) body.require_confident_baseline = true
  if (input.min_subscribers !== null && input.min_subscribers !== undefined) {
    body.min_subscribers = input.min_subscribers
  }
  if (input.max_subscribers !== null && input.max_subscribers !== undefined) {
    body.max_subscribers = input.max_subscribers
  }
  return invokeEdgeFunction<{ run: ResearchRun }>('market-radar', body)
}

export async function mapChannelMarket(
  input: string | { channel_id?: string | null; youtube_channel?: string | null },
): Promise<{ run: ResearchRun }> {
  if (typeof input === 'string') {
    return invokeEdgeFunction<{ run: ResearchRun }>('market-map', { channel_id: input })
  }
  const body: Record<string, unknown> = {}
  if (input.channel_id?.trim()) body.channel_id = input.channel_id.trim()
  if (input.youtube_channel?.trim()) body.youtube_channel = input.youtube_channel.trim()
  return invokeEdgeFunction<{ run: ResearchRun }>('market-map', body)
}
