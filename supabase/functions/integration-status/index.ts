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
import { getYouTubeDataKeyStatus, getYoutubeAnalyticsStatus } from '../_shared/youtube.ts'
import { parseConnectionSettings } from '../_shared/youtubeOAuth.ts'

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
    const auth = await requireUser(req)

    const admin = getAdminClientOrNull()
    const vault = await getVaultStatus(admin)
    const deepseek = await getDeepSeekKeyStatus(admin)
    const firecrawl = await getFirecrawlStatuses(admin)
    const youtubeData = await getYouTubeDataKeyStatus(admin)
    const youtubeAnalytics = await getYoutubeAnalyticsStatus(admin)

    const { data: youtubeConfig } = await auth.client
      .from('integration_configs')
      .select('settings')
      .eq('provider', 'youtube_analytics')
      .maybeSingle()
    const youtubeConnection = parseConnectionSettings(
      youtubeConfig?.settings ?? null,
      youtubeAnalytics.fields.refreshToken.configured,
    )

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
          configured: youtubeData.configured,
          source: youtubeData.source,
        },
        youtube_analytics: {
          ...youtubeAnalytics,
          connection: youtubeConnection,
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
