import type { ChannelSnapshot } from '@/types/domain'
import { requireSupabase } from './client'

export async function listChannelSnapshots(): Promise<ChannelSnapshot[]> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('channel_snapshots')
    .select('*')
    .order('captured_at', { ascending: false })
  if (error) throw error
  return data ?? []
}
