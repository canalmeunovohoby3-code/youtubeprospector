import { createClient } from '@supabase/supabase-js'
import { env, isSupabaseConfigured } from '@/lib/env'
import { SupabaseNotConfiguredError } from '@/lib/utils'
import type { Database } from '@/types/database'

export const supabase = isSupabaseConfigured
  ? createClient<Database>(env.supabaseUrl, env.supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
      },
    })
  : null

export function requireSupabase() {
  if (!supabase) throw new SupabaseNotConfiguredError()
  return supabase
}

export async function requireUserId(): Promise<string> {
  const client = requireSupabase()
  const { data, error } = await client.auth.getUser()
  if (error || !data.user) {
    throw new Error('Sua sessão expirou. Entre novamente para continuar.')
  }
  return data.user.id
}
