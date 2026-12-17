import type { Channel, ChannelMonitor, MonitorWithChannel } from '@/types/domain'
import { requireSupabase, requireUserId } from './client'
import { recordOperation } from './logs'

export type MonitorInput = {
  channel_id: string
  frequency: ChannelMonitor['frequency']
}

export async function listMonitors(): Promise<MonitorWithChannel[]> {
  const client = requireSupabase()
  const [monitorsResult, channelsResult, snapshotsResult] = await Promise.all([
    client.from('channel_monitors').select('*').order('created_at', { ascending: false }),
    client.from('channels').select('id, title, handle, is_owned, thumbnail_url'),
    client.from('channel_snapshots').select('monitor_id'),
  ])
  if (monitorsResult.error) throw monitorsResult.error
  if (channelsResult.error) throw channelsResult.error
  if (snapshotsResult.error) throw snapshotsResult.error

  const channelById = new Map<
    string,
    Pick<Channel, 'id' | 'title' | 'handle' | 'is_owned' | 'thumbnail_url'>
  >()
  for (const channel of channelsResult.data ?? []) {
    channelById.set(channel.id, channel)
  }
  const snapshotCountByMonitor = new Map<string, number>()
  for (const snapshot of snapshotsResult.data ?? []) {
    snapshotCountByMonitor.set(
      snapshot.monitor_id,
      (snapshotCountByMonitor.get(snapshot.monitor_id) ?? 0) + 1,
    )
  }

  return (monitorsResult.data ?? []).map((monitor) => ({
    ...monitor,
    channel: channelById.get(monitor.channel_id) ?? null,
    snapshot_count: snapshotCountByMonitor.get(monitor.id) ?? 0,
  }))
}

export async function createMonitor(input: MonitorInput): Promise<ChannelMonitor> {
  const client = requireSupabase()
  const userId = await requireUserId()
  const { data, error } = await client
    .from('channel_monitors')
    .insert({
      user_id: userId,
      channel_id: input.channel_id,
      frequency: input.frequency,
    })
    .select('*')
    .single()
  if (error) {
    if (error.code === '23505') {
      throw new Error('Este canal já possui um monitor configurado.')
    }
    throw error
  }

  await recordOperation({
    action: 'monitor.created',
    entity_type: 'channel_monitor',
    entity_id: data.id,
    detail: { channel_id: data.channel_id, frequency: data.frequency },
  })
  return data
}

export async function updateMonitor(
  id: string,
  patch: Partial<Pick<ChannelMonitor, 'frequency' | 'is_active'>>,
): Promise<ChannelMonitor> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('channel_monitors')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error

  await recordOperation({
    action: 'monitor.updated',
    entity_type: 'channel_monitor',
    entity_id: id,
    detail: { ...patch },
  })
  return data
}

export async function deleteMonitor(id: string): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.from('channel_monitors').delete().eq('id', id)
  if (error) throw error
  await recordOperation({
    action: 'monitor.deleted',
    entity_type: 'channel_monitor',
    entity_id: id,
  })
}
