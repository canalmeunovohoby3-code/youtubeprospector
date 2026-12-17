import type { Json } from '@/types/database'
import type { Profile } from '@/types/domain'
import { requireSupabase } from './client'

export async function getProfile(userId: string): Promise<Profile | null> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('profiles')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw error
  return data
}

export async function ensureProfile(userId: string, fallbackName: string | null): Promise<Profile> {
  const existing = await getProfile(userId)
  if (existing) return existing
  const client = requireSupabase()
  const { data, error } = await client
    .from('profiles')
    .upsert(
      { user_id: userId, display_name: fallbackName },
      { onConflict: 'user_id' },
    )
    .select('*')
    .single()
  if (error) throw error
  return data
}

export async function updateProfile(
  userId: string,
  patch: { display_name?: string | null; preferences?: Json },
): Promise<Profile> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('profiles')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('user_id', userId)
    .select('*')
    .single()
  if (error) throw error
  return data
}
