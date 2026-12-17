import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'

export type OperationStatus = 'success' | 'error' | 'info'

export type OperationLogEntry = {
  userId: string
  action: string
  entityType?: string
  entityId?: string | null
  status?: OperationStatus
  detail?: Record<string, unknown>
}

/**
 * Registra uma operação no histórico do usuário.
 * Nunca lança erro: o histórico é auxiliar e não deve interromper a ação principal.
 */
export async function logOperation(client: SupabaseClient, entry: OperationLogEntry): Promise<void> {
  try {
    const { error } = await client.from('operation_logs').insert({
      user_id: entry.userId,
      action: entry.action,
      entity_type: entry.entityType ?? null,
      entity_id: entry.entityId ?? null,
      status: entry.status ?? 'success',
      detail: entry.detail ?? {},
    })
    if (error) console.error('Falha ao registrar operation_log:', error.message)
  } catch (error) {
    console.error('Falha inesperada ao registrar operation_log:', error)
  }
}
