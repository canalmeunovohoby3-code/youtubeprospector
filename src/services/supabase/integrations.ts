import type { Json } from '@/types/database'
import type { IntegrationConfig, IntegrationProvider } from '@/types/domain'
import { requireSupabase, requireUserId } from './client'

export async function listIntegrationConfigs(): Promise<IntegrationConfig[]> {
  const client = requireSupabase()
  const { data, error } = await client.from('integration_configs').select('*')
  if (error) throw error
  return data ?? []
}

export async function upsertIntegrationConfig(
  provider: IntegrationProvider,
  patch: { is_enabled?: boolean; model?: string | null; settings?: Json },
): Promise<IntegrationConfig> {
  const client = requireSupabase()
  const userId = await requireUserId()
  const { data, error } = await client
    .from('integration_configs')
    .upsert(
      {
        user_id: userId,
        provider,
        ...patch,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,provider' },
    )
    .select('*')
    .single()
  if (error) throw error
  return data
}
