import { createClient, type SupabaseClient, type User } from 'jsr:@supabase/supabase-js@2'
import { HttpError } from './http.ts'

function getSupabaseEnv(): { url: string; anonKey: string } {
  const url = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  if (!url || !anonKey) {
    throw new HttpError('Ambiente do Supabase indisponível na função.', 500)
  }
  return { url, anonKey }
}

export function createUserClient(req: Request): SupabaseClient {
  const { url, anonKey } = getSupabaseEnv()
  const authorization = req.headers.get('Authorization')
  if (!authorization) {
    throw new HttpError('Autenticação obrigatória.', 401)
  }
  return createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export async function requireUser(
  req: Request,
): Promise<{ user: User; client: SupabaseClient }> {
  const client = createUserClient(req)
  const { data, error } = await client.auth.getUser()
  if (error || !data.user) {
    throw new HttpError('Sessão inválida ou expirada. Faça login novamente.', 401)
  }
  return { user: data.user, client }
}
