import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import { HttpError } from './http.ts'
import type { KeyTestResult } from './keyTest.ts'
import {
  YOUTUBE_API_SECRET_NAME,
  YOUTUBE_OAUTH_CLIENT_ID_SECRET_NAME,
  YOUTUBE_OAUTH_CLIENT_SECRET_SECRET_NAME,
  YOUTUBE_OAUTH_REFRESH_TOKEN_SECRET_NAME,
  getAdminClientOrNull,
  resolveIntegrationKey,
  type KeySource,
} from './secrets.ts'

const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3'
const PROBE_TIMEOUT_MS = 20_000

export type KeyStatusInfo = {
  configured: boolean
  source: KeySource
}

export type YouTubeAnalyticsStatus = {
  configured: boolean
  oauthReady: boolean
  fields: {
    clientId: KeyStatusInfo
    clientSecret: KeyStatusInfo
    refreshToken: KeyStatusInfo
  }
}

export async function getYouTubeDataKeyStatus(
  admin: SupabaseClient | null,
): Promise<KeyStatusInfo> {
  const resolved = await resolveIntegrationKey(admin, YOUTUBE_API_SECRET_NAME, 'YOUTUBE_API_KEY')
  return { configured: Boolean(resolved), source: resolved?.source ?? null }
}

/**
 * Status apenas das credenciais OAuth armazenadas (Vault ou ambiente).
 * O fluxo OAuth da YouTube Analytics API ainda não está implementado.
 */
export async function getYoutubeAnalyticsStatus(
  admin: SupabaseClient | null,
): Promise<YouTubeAnalyticsStatus> {
  const [clientId, clientSecret, refreshToken] = await Promise.all([
    resolveIntegrationKey(admin, YOUTUBE_OAUTH_CLIENT_ID_SECRET_NAME, 'YOUTUBE_OAUTH_CLIENT_ID'),
    resolveIntegrationKey(
      admin,
      YOUTUBE_OAUTH_CLIENT_SECRET_SECRET_NAME,
      'YOUTUBE_OAUTH_CLIENT_SECRET',
    ),
    resolveIntegrationKey(
      admin,
      YOUTUBE_OAUTH_REFRESH_TOKEN_SECRET_NAME,
      'YOUTUBE_OAUTH_REFRESH_TOKEN',
    ),
  ])

  const info = (resolved: Awaited<ReturnType<typeof resolveIntegrationKey>>): KeyStatusInfo => ({
    configured: Boolean(resolved),
    source: resolved?.source ?? null,
  })

  return {
    configured: Boolean(clientId || clientSecret || refreshToken),
    oauthReady: Boolean(clientId && clientSecret && refreshToken),
    fields: {
      clientId: info(clientId),
      clientSecret: info(clientSecret),
      refreshToken: info(refreshToken),
    },
  }
}

function safeMessage(message: string | undefined | null, apiKey: string): string | null {
  if (!message) return null
  const trimmed = message.trim()
  if (!trimmed) return null
  return trimmed.split(apiKey).join('[chave]').slice(0, 240)
}

/**
 * Teste real de conexão com a YouTube Data API v3 (não usa dados fictícios).
 * Consulta videoCategories (1 unidade de cota) e classifica a resposta.
 */
export async function probeYouTubeDataKey(apiKey: string): Promise<KeyTestResult> {
  const params = new URLSearchParams({
    part: 'snippet',
    regionCode: 'US',
    key: apiKey,
  })
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS)

  try {
    const response = await fetch(`${YOUTUBE_API_BASE}/videoCategories?${params.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })

    let payload: Record<string, unknown> | null = null
    try {
      payload = (await response.json()) as Record<string, unknown>
    } catch {
      payload = null
    }

    if (response.ok) {
      const items = Array.isArray(payload?.items) ? payload.items : null
      if (!items) {
        return {
          status: 'configuration_error',
          message: 'A YouTube Data API respondeu com sucesso, mas em formato inesperado.',
          httpStatus: response.status,
        }
      }
      return {
        status: 'ok',
        message: `Conexão com a YouTube Data API v3 estabelecida. ${items.length} categoria(s) de vídeo consultada(s).`,
        httpStatus: response.status,
        details: { itemCount: items.length },
      }
    }

    const error = (payload as {
      error?: {
        message?: string
        errors?: Array<{ reason?: string; message?: string }>
      }
    } | null)?.error
    const reasons = (error?.errors ?? [])
      .map((item) => item?.reason ?? '')
      .filter(Boolean)
      .join(',')
      .toLowerCase()
    const apiMessage = safeMessage(error?.message, apiKey)
    const lower = (apiMessage ?? '').toLowerCase()
    const details = {
      httpStatus: response.status,
      ...(reasons ? { googleReason: reasons } : {}),
    }

    const keyInvalid =
      lower.includes('api key not valid') ||
      lower.includes('invalid api key') ||
      lower.includes('api_key_invalid') ||
      reasons.includes('keyinvalid') ||
      response.status === 401

    if (keyInvalid) {
      return {
        status: 'invalid',
        message: 'Chave recusada pela YouTube Data API v3. Verifique se a API Key está correta.',
        httpStatus: response.status,
        details,
      }
    }

    if (response.status === 429) {
      return {
        status: 'rate_limited',
        message: 'Limite de requisições da YouTube Data API v3 atingido. Aguarde para testar novamente.',
        httpStatus: response.status,
        details,
      }
    }

    const quotaExceeded =
      response.status === 403 &&
      (reasons.includes('quotaexceeded') ||
        reasons.includes('dailylimitexceeded') ||
        reasons.includes('ratelimitexceeded') ||
        lower.includes('quota exceeded') ||
        lower.includes('quota has been exceeded'))

    if (quotaExceeded) {
      return {
        status: 'rate_limited',
        message: 'Cota da YouTube Data API v3 excedida para esta chave/projeto. Tente novamente mais tarde.',
        httpStatus: response.status,
        details,
      }
    }

    if (response.status === 403) {
      return {
        status: 'configuration_error',
        message:
          apiMessage ??
          'A YouTube Data API recusou a chave (HTTP 403). Verifique se a API está habilitada e se as restrições da chave permitem este uso.',
        httpStatus: response.status,
        details,
      }
    }

    if (response.status === 404) {
      return {
        status: 'configuration_error',
        message: 'Endpoint da YouTube Data API v3 não encontrado (HTTP 404).',
        httpStatus: response.status,
        details,
      }
    }

    if (response.status >= 500) {
      return {
        status: 'unavailable',
        message: `YouTube Data API v3 indisponível no momento (HTTP ${response.status}).`,
        httpStatus: response.status,
      }
    }

    return {
      status: 'configuration_error',
      message: apiMessage
        ? `YouTube Data API v3 recusou a requisição (HTTP ${response.status}): ${apiMessage}`
        : `Resposta inesperada da YouTube Data API v3 (HTTP ${response.status}).`,
      httpStatus: response.status,
      details,
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      return {
        status: 'unavailable',
        message: 'Tempo limite excedido ao conectar à YouTube Data API v3.',
      }
    }
    return {
      status: 'unavailable',
      message: 'Falha de rede ao conectar à YouTube Data API v3.',
    }
  } finally {
    clearTimeout(timeout)
  }
}

/**
 * Cliente server-side da YouTube Data API v3 (dados públicos).
 * A chave é resolvida do Vault (prioridade) ou do ambiente do servidor e nunca
 * sai do backend.
 */
export async function youtubeApi<T>(
  resource: string,
  params: Record<string, string>,
): Promise<T> {
  const admin = getAdminClientOrNull()
  const resolved = await resolveIntegrationKey(admin, YOUTUBE_API_SECRET_NAME, 'YOUTUBE_API_KEY')
  if (!resolved) {
    throw new HttpError(
      'Nenhuma chave da YouTube Data API configurada. Insira a chave em Integrações ou defina YOUTUBE_API_KEY nos secrets do Supabase.',
      503,
    )
  }

  const searchParams = new URLSearchParams({ ...params, key: resolved.key })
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
      const apiMessage = safeMessage(
        (payload as { error?: { message?: string } } | null)?.error?.message,
        resolved.key,
      )
      const lower = (apiMessage ?? '').toLowerCase()

      if (
        lower.includes('api key not valid') ||
        lower.includes('invalid api key') ||
        lower.includes('api_key_invalid')
      ) {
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
