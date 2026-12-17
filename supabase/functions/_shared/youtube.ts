import { HttpError } from './http.ts'

const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3'

export function isYouTubeDataConfigured(): boolean {
  return Boolean(Deno.env.get('YOUTUBE_API_KEY')?.trim())
}

export function getYoutubeAnalyticsStatus(): { configured: boolean; oauthReady: boolean } {
  const clientId = Deno.env.get('YOUTUBE_OAUTH_CLIENT_ID')?.trim()
  const clientSecret = Deno.env.get('YOUTUBE_OAUTH_CLIENT_SECRET')?.trim()
  const refreshToken = Deno.env.get('YOUTUBE_OAUTH_REFRESH_TOKEN')?.trim()
  const configured = Boolean(clientId || clientSecret || refreshToken)
  const oauthReady = Boolean(clientId && clientSecret && refreshToken)
  return { configured, oauthReady }
}

/**
 * Cliente server-side da YouTube Data API v3 (dados públicos).
 * A chave permanece exclusivamente no servidor.
 */
export async function youtubeApi<T>(
  resource: string,
  params: Record<string, string>,
): Promise<T> {
  const apiKey = Deno.env.get('YOUTUBE_API_KEY')?.trim()
  if (!apiKey) {
    throw new HttpError(
      'YOUTUBE_API_KEY não configurada nos secrets do Supabase. Configure a chave para usar a YouTube Data API.',
      503,
    )
  }

  const searchParams = new URLSearchParams({ ...params, key: apiKey })
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 30_000)

  try {
    const response = await fetch(`${YOUTUBE_API_BASE}/${resource}?${searchParams.toString()}`, {
      method: 'GET',
      signal: controller.signal,
    })
    const rawText = await response.text()
    let payload: Record<string, unknown> | null = null
    try {
      payload = JSON.parse(rawText) as Record<string, unknown>
    } catch {
      payload = null
    }

    if (!response.ok) {
      const apiMessage = (
        payload as { error?: { message?: string } } | null
      )?.error?.message
      if (response.status === 400 && apiMessage?.toLowerCase().includes('api key not valid')) {
        throw new HttpError('A YouTube Data API recusou a chave (API key not valid).', 502)
      }
      if (response.status === 403) {
        throw new HttpError(
          apiMessage
            ? `YouTube Data API recusou a requisição (403): ${apiMessage}`
            : 'YouTube Data API recusou a requisição (403). Verifique cota, restrições da chave e API habilitada.',
          502,
        )
      }
      throw new HttpError(
        apiMessage
          ? `Erro da YouTube Data API: ${apiMessage}`
          : `Erro da YouTube Data API (HTTP ${response.status}).`,
        502,
      )
    }

    if (!payload) {
      throw new HttpError('A YouTube Data API retornou uma resposta inválida.', 502)
    }
    return payload as T
  } catch (error) {
    if (error instanceof HttpError) throw error
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new HttpError('Tempo limite excedido ao consultar a YouTube Data API.', 504)
    }
    throw new HttpError('Falha de rede ao conectar à YouTube Data API.', 502)
  } finally {
    clearTimeout(timeout)
  }
}
