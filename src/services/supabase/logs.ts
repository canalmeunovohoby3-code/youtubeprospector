import type { Json, TablesInsert } from '@/types/database'
import type { OperationLog } from '@/types/domain'
import { requireSupabase } from './client'

type LogInput = {
  action: string
  entity_type?: string
  entity_id?: string | null
  status?: OperationLog['status']
  detail?: Json
}

export async function recordOperation(input: LogInput): Promise<void> {
  try {
    const client = requireSupabase()
    const payload: TablesInsert<'operation_logs'> = {
      action: input.action,
      entity_type: input.entity_type ?? null,
      entity_id: input.entity_id ?? null,
      status: input.status ?? 'success',
      detail: input.detail ?? {},
    }
    await client.from('operation_logs').insert(payload)
  } catch {
    // O histórico é auxiliar e nunca deve interromper a ação principal.
  }
}

export async function listRecentLogs(limit = 8): Promise<OperationLog[]> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('operation_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return data ?? []
}
