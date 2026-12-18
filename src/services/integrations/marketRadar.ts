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
}): Promise<{ run: ResearchRun }> {
  const body: Record<string, unknown> = { kind: input.kind }
  if (input.query?.trim()) body.query = input.query.trim()
  if (input.channel_id) body.channel_id = input.channel_id
  if (input.video_format) body.video_format = input.video_format
  if (input.period_days) body.period_days = input.period_days
  if (input.channel_size && input.channel_size !== 'all') body.channel_size = input.channel_size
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
