import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import { sanitizeErrorMessage } from '../_shared/http.ts'
import { logOperation } from '../_shared/operationLog.ts'
import {
  YOUTUBE_OAUTH_REFRESH_TOKEN_SECRET_NAME,
  getAdminClientOrNull,
  resolveIntegrationKey,
  setVaultSecret,
} from '../_shared/secrets.ts'
import {
  GoogleOAuthError,
  clearYouTubeAccessTokenCache,
  exchangeAuthorizationCode,
  fetchAuthorizedYouTubeChannel,
  getFallbackAppOrigin,
  getYouTubeOAuthConfig,
  getYouTubeOAuthRedirectUri,
  runYouTubeAnalyticsCheck,
  saveYouTubeConnectionMetadata,
  verifyOAuthState,
} from '../_shared/youtubeOAuth.ts'

type ErrorReason =
  | 'access_denied'
  | 'authorization_failed'
  | 'invalid_state'
  | 'missing_code'
  | 'not_configured'
  | 'token_exchange_failed'
  | 'missing_refresh_token'
  | 'save_failed'
  | 'server_unavailable'
  | 'callback_failed'

function redirectTo(origin: string, params: Record<string, string>): Response {
  const target = new URL('/integracoes', origin)
  for (const [key, value] of Object.entries(params)) target.searchParams.set(key, value)
  return new Response(null, {
    status: 302,
    headers: {
      Location: target.toString(),
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
    },
  })
}

/**
 * Callback público do OAuth 2.0 do Google (GET). Não exige JWT porque é uma
 * navegação de redirect do navegador; a proteção CSRF é o state assinado
 * (HMAC-SHA256, curta duração, vinculado ao usuário). Tokens nunca são
 * devolvidos ao navegador: apenas um redirect de volta à aplicação com um
 * código de status.
 */
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200 })
  }
  if (req.method !== 'GET') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET' } })
  }

  const url = new URL(req.url)
  const fallbackOrigin = getFallbackAppOrigin()
  const stateParam = url.searchParams.get('state')
  const code = url.searchParams.get('code')
  const providerError = url.searchParams.get('error')

  let userId: string | null = null
  let returnOrigin = fallbackOrigin
  let admin: SupabaseClient | null = null

  const fail = async (reason: ErrorReason): Promise<Response> => {
    if (admin && userId) {
      await logOperation(admin, {
        userId,
        action: 'youtube_oauth.callback_failed',
        entityType: 'integration',
        status: 'error',
        detail: { reason },
      })
    }
    return redirectTo(returnOrigin, { youtube: 'error', reason })
  }

  try {
    if (stateParam) {
      try {
        const state = await verifyOAuthState(stateParam)
        userId = state.uid
        returnOrigin = state.ret
      } catch {
        // State inválido ou expirado: não confia em dados do state.
      }
    }

    if (providerError) {
      return redirectTo(returnOrigin, {
        youtube: 'error',
        reason: providerError === 'access_denied' ? 'access_denied' : 'authorization_failed',
      })
    }
    if (!userId) {
      return redirectTo(fallbackOrigin, { youtube: 'error', reason: 'invalid_state' })
    }
    if (!code) {
      return await fail('missing_code')
    }

    admin = getAdminClientOrNull()
    if (!admin) {
      return await fail('server_unavailable')
    }

    let config
    try {
      config = await getYouTubeOAuthConfig(admin)
    } catch {
      return await fail('not_configured')
    }

    let redirectUri: string
    try {
      redirectUri = getYouTubeOAuthRedirectUri()
    } catch {
      return await fail('callback_failed')
    }

    let tokens
    try {
      tokens = await exchangeAuthorizationCode({
        code,
        redirectUri,
        clientId: config.clientId,
        clientSecret: config.clientSecret,
      })
    } catch (error) {
      return await fail(
        error instanceof GoogleOAuthError && error.code === 'invalid_grant'
          ? 'authorization_failed'
          : 'token_exchange_failed',
      )
    }

    let refreshToken = tokens.refreshToken
    let refreshAlreadyInVault = false
    if (!refreshToken) {
      const existing = await resolveIntegrationKey(
        admin,
        YOUTUBE_OAUTH_REFRESH_TOKEN_SECRET_NAME,
        'YOUTUBE_OAUTH_REFRESH_TOKEN',
      ).catch(() => null)
      if (existing) {
        refreshToken = existing.key
        refreshAlreadyInVault = existing.source === 'vault'
      }
    }
    if (!refreshToken) {
      return await fail('missing_refresh_token')
    }

    if (!refreshAlreadyInVault) {
      try {
        await setVaultSecret(admin, YOUTUBE_OAUTH_REFRESH_TOKEN_SECRET_NAME, refreshToken)
      } catch {
        return await fail('save_failed')
      }
    }

    clearYouTubeAccessTokenCache(userId)

    let channel = null
    try {
      channel = await fetchAuthorizedYouTubeChannel(tokens.accessToken)
    } catch {
      channel = null
    }

    const check = await runYouTubeAnalyticsCheck(admin, userId)

    try {
      await saveYouTubeConnectionMetadata(admin, userId, { channel, check })
    } catch {
      return await fail('save_failed')
    }

    await logOperation(admin, {
      userId,
      action: 'youtube_oauth.connected',
      entityType: 'integration',
      status: 'success',
      detail: {
        channel_connected: Boolean(channel),
        check_ok: check.status === 'ok',
      },
    })

    return redirectTo(returnOrigin, {
      youtube: 'connected',
      check: check.status === 'ok' ? 'ok' : 'failed',
    })
  } catch (error) {
    console.error(
      'youtube-oauth-callback: erro inesperado',
      sanitizeErrorMessage(error),
    )
    return await fail('callback_failed')
  }
})
