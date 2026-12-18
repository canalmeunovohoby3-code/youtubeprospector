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
  const { error } = await client.from('research_runs').delete().eq('user_id', userId)
  if (error) throw error
  await recordOperation({
    action: 'research.cleared',
    entity_type: 'research_run',
    detail: { scope: 'user_all' },
  })
}
