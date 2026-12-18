import type { ResearchRun } from '@/types/domain'
import { requireSupabase, requireUserId } from './client'
import { recordOperation } from './logs'

export async function listResearchRuns(limit = 50): Promise<ResearchRun[]> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('research_runs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return data ?? []
}

export async function clearResearchRuns(): Promise<void> {
  const client = requireSupabase()
  const userId = await requireUserId()
  // Preserva o mapa de mercado mais recente de cada canal (perfil editorial central),
  // apagando apenas o histórico de radares e mapas antigos excedentes.
  const { data: channelMaps } = await client
    .from('research_runs')
    .select('id,channel_id')
    .eq('user_id', userId)
    .eq('kind', 'channel_map')
    .order('created_at', { ascending: false })
  const seenChannels = new Set<string>()
  const keepIds: string[] = []
  for (const row of channelMaps ?? []) {
    const key = typeof row.channel_id === 'string' && row.channel_id ? row.channel_id : 'none'
    if (seenChannels.has(key)) continue
    seenChannels.add(key)
    keepIds.push(row.id)
  }
  let deleteQuery = client.from('research_runs').delete().eq('user_id', userId)
  if (keepIds.length > 0) {
    deleteQuery = deleteQuery.not('id', 'in', `(${keepIds.join(',')})`)
  }
  const { error } = await deleteQuery
  if (error) throw error
  await recordOperation({
    action: 'research.cleared',
    entity_type: 'research_run',
    detail: { scope: 'history_except_latest_channel_maps', preserved_profiles: keepIds.length },
  })
}
