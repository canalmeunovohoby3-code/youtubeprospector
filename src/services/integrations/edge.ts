import { requireSupabase } from '@/services/supabase/client'

export async function invokeEdgeFunction<T>(name: string, body?: Record<string, unknown>): Promise<T> {
  const client = requireSupabase()
  const { data, error } = await client.functions.invoke(name, { body })
  if (error) {
    let message = error.message || 'Falha ao chamar a função.'
    const context = (error as { context?: unknown }).context
    if (context && typeof context === 'object') {
      const response = context as { status?: number; json?: () => Promise<unknown> }
      if (response.status === 404) {
        throw new Error(
          `A função "${name}" não foi encontrada no Supabase. Implante as Edge Functions conforme as configurações do projeto.`,
        )
      }
      if (typeof response.json === 'function') {
        try {
          const payload = (await response.json()) as { error?: unknown }
          if (typeof payload?.error === 'string' && payload.error.length > 0) {
            message = payload.error
          }
        } catch {
          // Mantém a mensagem original quando o corpo não é JSON.
        }
      }
    }
    throw new Error(message)
  }
  return data as T
}
