import type { ChannelSnapshot } from '@/types/domain'
import { invokeEdgeFunction } from './edge'

export async function syncChannel(channelId: string): Promise<{ snapshot: ChannelSnapshot }> {
  return invokeEdgeFunction<{ snapshot: ChannelSnapshot }>('channel-sync', {
    action: 'sync_channel',
    channel_id: channelId,
  })
}
