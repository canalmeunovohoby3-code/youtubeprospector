import type { ResearchRun } from '@/types/domain'
import { requireSupabase } from './client'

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
