import type { ResearchRun } from '@/types/domain'
import type { RadarKind } from '@/types/radar'
import { invokeEdgeFunction } from './edge'

export async function runMarketRadar(input: {
  query: string
  kind: RadarKind
}): Promise<{ run: ResearchRun }> {
  return invokeEdgeFunction<{ run: ResearchRun }>('market-radar', {
    query: input.query,
    kind: input.kind,
  })
}

export async function mapChannelMarket(channelId: string): Promise<{ run: ResearchRun }> {
  return invokeEdgeFunction<{ run: ResearchRun }>('market-map', {
    channel_id: channelId,
  })
}
