import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import { requireUser } from '../_shared/auth.ts'
import {
  errorResponse,
  handleOptions,
  HttpError,
  jsonResponse,
  methodNotAllowed,
  readJsonBody,
  sanitizeErrorMessage,
} from '../_shared/http.ts'
import { logOperation } from '../_shared/operationLog.ts'
import {
  YOUTUBE_OAUTH_REFRESH_TOKEN_SECRET_NAME,
  deleteVaultSecret,
  getAdminClientOrNull,
  requireAdminClient,
  resolveIntegrationKey,
} from '../_shared/secrets.ts'
import {
  YOUTUBE_OAUTH_SCOPES,
  buildYouTubeAuthUrl,
  clearYouTubeAccessTokenCache,
  clearYouTubeConnectionMetadata,
  createOAuthState,
  getYouTubeOAuthConfig,
  getYouTubeOAuthRedirectUri,
  resolveAllowedReturnOrigin,
  revokeGoogleToken,
  runYouTubeAnalyticsCheck,
  updateYouTubeCheckMetadata,
  upsertOwnedChannelFromYouTube,
  type YouTubeChannelInfo,
} from '../_shared/youtubeOAuth.ts'

/**
 * Fluxo OAuth 2.0 da YouTube Analytics API (função protegida por JWT).
 * Ações:
 *   start      -> gera state assinado (CSRF) e retorna a URL de consentimento do Google
 *   test       -> renova o access token se necessário e consulta a YouTube Analytics API
 *   disconnect -> revoga/remove o refresh token do Vault e limpa os metadados
 */
Deno.serve(async (req) => {
  const preflight = handleOptions(req)
  if (preflight) return preflight
  if (req.method !== 'POST') return methodNotAllowed()

  let userId: string | null = null
  let client: SupabaseClient | null = null
  let action = 'unknown'

  try {
    const auth = await requireUser(req)
    userId = auth.user.id
    client = auth.client

    const body = await readJsonBody(req)
    action = typeof body.action === 'string' ? body.action.trim().toLowerCase() : ''

    if (action === 'start') {
      const returnOrigin = resolveAllowedReturnOrigin(
        typeof body.returnTo === 'string' ? body.returnTo : null,
      )
      if (!returnOrigin) {
        throw new HttpError('Origem de retorno não permitida para o fluxo OAuth.', 400)
      }
      const admin = getAdminClientOrNull()
      const config = await getYouTubeOAuthConfig(admin)
      const redirectUri = getYouTubeOAuthRedirectUri()
      const state = await createOAuthState(auth.user.id, returnOrigin)
      const authUrl = buildYouTubeAuthUrl({ clientId: config.clientId, redirectUri, state })

      await logOperation(client, {
        userId: auth.user.id,
        action: 'youtube_oauth.started',
        entityType: 'integration',
        status: 'success',
        detail: { scopes: [...YOUTUBE_OAUTH_SCOPES] },
      })

      return jsonResponse({ authUrl })
    }

    if (action === 'test') {
      const admin = requireAdminClient()
      const result = await runYouTubeAnalyticsCheck(admin, auth.user.id)

      // Mantém o canal próprio sincronizado com os dados reais da API
      // (também importa o canal caso a conexão tenha sido feita antes desta rotina).
      const channel = (result.details as { channel?: YouTubeChannelInfo } | undefined)?.channel
      if (result.status === 'ok' && channel?.id) {
        try {
          await upsertOwnedChannelFromYouTube(admin, auth.user.id, channel)
        } catch {
          // A importação do canal não invalida o resultado da consulta Analytics.
        }
      }

      await updateYouTubeCheckMetadata(admin, auth.user.id, result)
      await logOperation(client, {
        userId: auth.user.id,
        action: 'youtube_oauth.tested',
        entityType: 'integration',
        status: result.status === 'ok' ? 'success' : 'error',
        detail: { result: result.status, http_status: result.httpStatus ?? null },
      })
      return jsonResponse({ result })
    }

    if (action === 'disconnect') {
      const admin = requireAdminClient()
      const resolved = await resolveIntegrationKey(
        admin,
        YOUTUBE_OAUTH_REFRESH_TOKEN_SECRET_NAME,
        'YOUTUBE_OAUTH_REFRESH_TOKEN',
      )
      if (resolved) {
        await revokeGoogleToken(resolved.key)
      }
      await deleteVaultSecret(admin, YOUTUBE_OAUTH_REFRESH_TOKEN_SECRET_NAME)
      clearYouTubeAccessTokenCache(auth.user.id)
      await clearYouTubeConnectionMetadata(admin, auth.user.id)

      await logOperation(client, {
        userId: auth.user.id,
        action: 'youtube_oauth.disconnected',
        entityType: 'integration',
        status: 'success',
        detail: { had_token: Boolean(resolved) },
      })
      return jsonResponse({ ok: true })
    }

    throw new HttpError('Ação inválida. Use "start", "test" ou "disconnect".', 400)
  } catch (error) {
    if (error instanceof HttpError) {
      return errorResponse(error.message, error.status, error.details)
    }
    console.error('youtube-oauth: erro inesperado', sanitizeErrorMessage(error))
    if (client && userId) {
      await logOperation(client, {
        userId,
        action: `youtube_oauth.${action}`,
        entityType: 'integration',
        status: 'error',
        detail: { error: sanitizeErrorMessage(error).slice(0, 200) },
      })
    }
    return errorResponse('Erro interno no fluxo OAuth do YouTube.', 500)
  }
})
