import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import { requireUser } from '../_shared/auth.ts'
import { probeDeepSeekKey } from '../_shared/deepseek.ts'
import {
  applyFirecrawlTestHealth,
  probeFirecrawlKey,
  resetFirecrawlKeyHealth,
} from '../_shared/firecrawl.ts'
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
  DEEPSEEK_SECRET_NAME,
  FIRECRAWL_TOTAL_KEYS,
  deleteVaultSecret,
  firecrawlEnvName,
  firecrawlSecretName,
  getAdminClientOrNull,
  requireAdminClient,
  resolveIntegrationKey,
  setVaultSecret,
} from '../_shared/secrets.ts'

type Target =
  | { provider: 'deepseek'; index: null; secretName: string; envName: string }
  | { provider: 'firecrawl'; index: number; secretName: string; envName: string }

function resolveTarget(body: Record<string, unknown>): Target {
  const provider = typeof body.provider === 'string' ? body.provider.trim().toLowerCase() : ''
  if (provider === 'deepseek') {
    return {
      provider: 'deepseek',
      index: null,
      secretName: DEEPSEEK_SECRET_NAME,
      envName: 'DEEPSEEK_API_KEY',
    }
  }
  if (provider === 'firecrawl') {
    const rawIndex = typeof body.index === 'number' ? body.index : Number(body.index)
    if (!Number.isInteger(rawIndex) || rawIndex < 1 || rawIndex > FIRECRAWL_TOTAL_KEYS) {
      throw new HttpError(
        `Índice de chave Firecrawl inválido. Use um valor de 1 a ${FIRECRAWL_TOTAL_KEYS}.`,
        400,
      )
    }
    return {
      provider: 'firecrawl',
      index: rawIndex,
      secretName: firecrawlSecretName(rawIndex),
      envName: firecrawlEnvName(rawIndex),
    }
  }
  throw new HttpError('Provedor inválido. Use "deepseek" ou "firecrawl".', 400)
}

function validateNewKey(value: unknown): string {
  if (typeof value !== 'string') {
    throw new HttpError('Informe o valor da chave.', 400)
  }
  const trimmed = value.trim()
  if (trimmed.length < 8 || trimmed.length > 512) {
    throw new HttpError('Chave inválida: o valor deve ter entre 8 e 512 caracteres.', 400)
  }
  if (/\s/.test(trimmed)) {
    throw new HttpError('Chave inválida: remova espaços ou quebras de linha.', 400)
  }
  return trimmed
}

function targetDetail(target: Target): Record<string, unknown> {
  return target.index !== null
    ? { provider: target.provider, index: target.index }
    : { provider: target.provider }
}

/**
 * Gerencia chaves de integração (DeepSeek e contas Firecrawl).
 * As chaves são gravadas no Supabase Vault via service_role e nunca retornam
 * ao navegador. Ações: save, delete, test.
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
    const target = resolveTarget(body)
    const admin = getAdminClientOrNull()

    if (action === 'save') {
      const value = validateNewKey(body.value)
      const requiredAdmin = requireAdminClient()
      await setVaultSecret(requiredAdmin, target.secretName, value)
      if (target.provider === 'firecrawl' && target.index !== null) {
        resetFirecrawlKeyHealth(target.index)
      }
      await logOperation(client, {
        userId: auth.user.id,
        action: 'integration_key.saved',
        entityType: 'integration',
        status: 'success',
        detail: targetDetail(target),
      })
      return jsonResponse({ ok: true, configured: true, source: 'vault' })
    }

    if (action === 'delete') {
      const requiredAdmin = requireAdminClient()
      await deleteVaultSecret(requiredAdmin, target.secretName)
      if (target.provider === 'firecrawl' && target.index !== null) {
        resetFirecrawlKeyHealth(target.index)
      }
      const remaining = await resolveIntegrationKey(requiredAdmin, target.secretName, target.envName)
      await logOperation(client, {
        userId: auth.user.id,
        action: 'integration_key.deleted',
        entityType: 'integration',
        status: 'success',
        detail: { ...targetDetail(target), has_env_fallback: Boolean(remaining) },
      })
      return jsonResponse({
        ok: true,
        configured: Boolean(remaining),
        source: remaining?.source ?? null,
      })
    }

    if (action === 'test') {
      const hasUnsavedValue = typeof body.value === 'string' && body.value.trim().length > 0
      let apiKey: string
      let testedSource: 'input' | 'vault' | 'env'

      if (hasUnsavedValue) {
        apiKey = validateNewKey(body.value)
        testedSource = 'input'
      } else {
        const resolved = await resolveIntegrationKey(admin, target.secretName, target.envName)
        if (!resolved) {
          const result = {
            status: 'not_configured' as const,
            message:
              target.provider === 'deepseek'
                ? 'Nenhuma API Key da DeepSeek configurada. Insira e salve a chave para testar.'
                : `Nenhuma chave configurada para a conta ${target.index} do Firecrawl.`,
          }
          await logOperation(client, {
            userId: auth.user.id,
            action: 'integration_key.tested',
            entityType: 'integration',
            status: 'info',
            detail: { ...targetDetail(target), result: result.status, tested_source: null },
          })
          return jsonResponse({ result, source: null })
        }
        apiKey = resolved.key
        testedSource = resolved.source
      }

      const result =
        target.provider === 'deepseek'
          ? await probeDeepSeekKey(apiKey)
          : await probeFirecrawlKey(apiKey)

      if (target.provider === 'firecrawl' && target.index !== null && testedSource !== 'input') {
        applyFirecrawlTestHealth(target.index, result)
      }

      await logOperation(client, {
        userId: auth.user.id,
        action: 'integration_key.tested',
        entityType: 'integration',
        status: result.status === 'ok' ? 'success' : 'error',
        detail: {
          ...targetDetail(target),
          result: result.status,
          http_status: result.httpStatus ?? null,
          tested_source: testedSource,
        },
      })

      return jsonResponse({ result, source: testedSource })
    }

    throw new HttpError('Ação inválida. Use "save", "delete" ou "test".', 400)
  } catch (error) {
    if (error instanceof HttpError) {
      return errorResponse(error.message, error.status, error.details)
    }
    console.error('integration-keys: erro inesperado', sanitizeErrorMessage(error))
    if (client && userId) {
      await logOperation(client, {
        userId,
        action: `integration_key.${action}`,
        entityType: 'integration',
        status: 'error',
        detail: { error: sanitizeErrorMessage(error).slice(0, 300) },
      })
    }
    return errorResponse('Erro interno ao gerenciar chaves de integração.', 500)
  }
})
