import type { Audit, AuditWithChannel, Channel } from '@/types/domain'
import { requireSupabase } from './client'

export async function listAudits(): Promise<AuditWithChannel[]> {
  const client = requireSupabase()
  const [auditsResult, channelsResult] = await Promise.all([
    client.from('audits').select('*').order('created_at', { ascending: false }),
    client.from('channels').select('id, title, handle'),
  ])
  if (auditsResult.error) throw auditsResult.error
  if (channelsResult.error) throw channelsResult.error

  const channelById = new Map<string, Pick<Channel, 'id' | 'title' | 'handle'>>()
  for (const channel of channelsResult.data ?? []) {
    channelById.set(channel.id, channel)
  }

  return (auditsResult.data ?? []).map((audit: Audit) => ({
    ...audit,
    channel: channelById.get(audit.channel_id) ?? null,
  }))
}
