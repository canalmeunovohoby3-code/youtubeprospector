import { requireUser } from '../_shared/auth.ts'
import { getDeepSeekKeyStatus, getDefaultDeepSeekModel } from '../_shared/deepseek.ts'
import { getFirecrawlStatuses } from '../_shared/firecrawl.ts'
import {
  errorResponse,
  handleOptions,
  HttpError,
  jsonResponse,
  sanitizeErrorMessage,
} from '../_shared/http.ts'
import { getAdminClientOrNull, getVaultStatus } from '../_shared/secrets.ts'
import { getYoutubeAnalyticsStatus, isYouTubeDataConfigured } from '../_shared/youtube.ts'

/**
 * Informa apenas SE cada integração está configurada no servidor e a origem
 * da chave (painel/Vault ou variável de ambiente). Nunca retorna valores.
 */
Deno.serve(async (req) => {
  const preflight = handleOptions(req)
  if (preflight) return preflight
  if (req.method !== 'GET' && req.method !== 'POST') {
    return errorResponse('Método não permitido. Use GET ou POST.', 405)
  }

  try {
    await requireUser(req)

    const admin = getAdminClientOrNull()
    const vault = await getVaultStatus(admin)
    const deepseek = await getDeepSeekKeyStatus(admin)
    const firecrawl = await getFirecrawlStatuses(admin)
    const analytics = getYoutubeAnalyticsStatus()

    return jsonResponse({
      providers: {
        deepseek: {
          configured: deepseek.configured,
          model: getDefaultDeepSeekModel(),
          source: deepseek.source,
        },
        firecrawl: {
          configured: firecrawl.configuredKeys > 0,
          configuredKeys: firecrawl.configuredKeys,
          totalKeys: firecrawl.totalKeys,
          keys: firecrawl.keys,
        },
        youtube_data: {
          configured: isYouTubeDataConfigured(),
        },
        youtube_analytics: {
          configured: analytics.configured,
          oauthReady: analytics.oauthReady,
        },
      },
      vaultAvailable: vault.available,
      serverTime: new Date().toISOString(),
    })
  } catch (error) {
    if (error instanceof HttpError) {
      return errorResponse(error.message, error.status)
    }
    console.error('integration-status: erro inesperado', sanitizeErrorMessage(error))
    return errorResponse('Erro interno ao verificar as integrações.', 500)
  }
})
