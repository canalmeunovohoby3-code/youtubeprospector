import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import { HttpError } from './http.ts'
import type { KeyTestResult } from './keyTest.ts'
import {
  FIRECRAWL_TOTAL_KEYS,
  firecrawlEnvName,
  firecrawlSecretName,
  getAdminClientOrNull,
  resolveIntegrationKey,
  type KeySource,
} from './secrets.ts'

const REQUEST_TIMEOUT_MS = 60_000
const PROBE_TIMEOUT_MS = 20_000

// Cooldowns por tipo de falha: evitam martelar contas inválidas, sem créditos
// ou com limite atingido, respeitando as condições de cada conta.
const INVALID_KEY_COOLDOWN_MS = 30 * 60 * 1000
const CREDIT_EXHAUSTED_COOLDOWN_MS = 30 * 60 * 1000
const RATE_LIMIT_FALLBACK_COOLDOWN_MS = 5 * 60 * 1000
const RATE_LIMIT_MAX_COOLDOWN_MS = 30 * 60 * 1000
const UNAVAILABLE_COOLDOWN_MS = 90 * 1000

export type FirecrawlKeyInfo = {
  index: number
  configured: boolean
  source: KeySource | null
}

export type FirecrawlStatuses = {
  keys: FirecrawlKeyInfo[]
  configuredKeys: number
  totalKeys: number
}

type FailureKind = 'invalid' | 'credit_exhausted' | 'rate_limited' | 'unavailable'

type KeyHealth = {
  cooldownUntil: number
  lastFailure: FailureKind
  lastErrorMessage: string | null
  lastFailureAt: number
}

type PoolKey = {
  index: number
  key: string
  source: KeySource
}

type AttemptRecord = {
  keyIndex: number
  outcome: FailureKind | 'ok'
  httpStatus?: number
  message?: string
}

type HttpResult = {
  ok: boolean
  status: number
  payload: Record<string, unknown> | null
  retryAfterMs: number | null
  networkError?: 'timeout' | 'network'
}

// Estado em memória por isolate: cursor round-robin e saúde das contas.
let cursor = 0
const keyHealth = new Map<number, KeyHealth>()

function getBaseUrl(): string {
  return (Deno.env.get('FIRECRAWL_BASE_URL')?.trim() || 'https://api.firecrawl.dev').replace(
    /\/+$/,
    '',
  )
}

export async function getFirecrawlStatuses(
  admin: SupabaseClient | null,
): Promise<FirecrawlStatuses> {
  const keys: FirecrawlKeyInfo[] = []
  for (let index = 1; index <= FIRECRAWL_TOTAL_KEYS; index += 1) {
    const resolved = await resolveIntegrationKey(
      admin,
      firecrawlSecretName(index),
      firecrawlEnvName(index),
    )
    keys.push({ index, configured: Boolean(resolved), source: resolved?.source ?? null })
  }
  return {
    keys,
    configuredKeys: keys.filter((item) => item.configured).length,
    totalKeys: FIRECRAWL_TOTAL_KEYS,
  }
}

async function loadPool(admin: SupabaseClient | null): Promise<PoolKey[]> {
  const pool: PoolKey[] = []
  for (let index = 1; index <= FIRECRAWL_TOTAL_KEYS; index += 1) {
    const resolved = await resolveIntegrationKey(
      admin,
      firecrawlSecretName(index),
      firecrawlEnvName(index),
    )
    if (resolved) pool.push({ index, key: resolved.key, source: resolved.source })
  }
  return pool
}

function cooldownMs(kind: FailureKind, retryAfterMs?: number | null): number {
  switch (kind) {
    case 'invalid':
      return INVALID_KEY_COOLDOWN_MS
    case 'credit_exhausted':
      return CREDIT_EXHAUSTED_COOLDOWN_MS
    case 'rate_limited':
      if (retryAfterMs && retryAfterMs > 0) {
        return Math.min(Math.max(retryAfterMs, 60_000), RATE_LIMIT_MAX_COOLDOWN_MS)
      }
      return RATE_LIMIT_FALLBACK_COOLDOWN_MS
    case 'unavailable':
      return UNAVAILABLE_COOLDOWN_MS
  }
}

function markFailure(
  index: number,
  kind: FailureKind,
  message: string | null,
  retryAfterMs?: number | null,
): void {
  keyHealth.set(index, {
    cooldownUntil: Date.now() + cooldownMs(kind, retryAfterMs),
    lastFailure: kind,
    lastErrorMessage: message ? message.slice(0, 300) : null,
    lastFailureAt: Date.now(),
  })
}

function isKeyAvailable(index: number): boolean {
  const health = keyHealth.get(index)
  return !health || health.cooldownUntil <= Date.now()
}

/**
 * Limpa o estado de saúde (usar ao salvar/remover uma chave ou após teste OK).
 */
export function resetFirecrawlKeyHealth(index?: number): void {
  if (typeof index === 'number') keyHealth.delete(index)
  else keyHealth.clear()
}

/**
 * Reflete o resultado de um teste manual no controle de rotação.
 */
export function applyFirecrawlTestHealth(index: number, result: KeyTestResult): void {
  if (result.status === 'ok') {
    keyHealth.delete(index)
    return
  }
  if (result.status === 'not_configured' || result.status === 'configuration_error') return
  const kind: FailureKind =
    result.status === 'invalid'
      ? 'invalid'
      : result.status === 'credit_exhausted'
        ? 'credit_exhausted'
        : result.status === 'rate_limited'
          ? 'rate_limited'
          : 'unavailable'
  markFailure(index, kind, result.message)
}

function selectKey(
  pool: PoolKey[],
  attempted: Set<number>,
): { entry: PoolKey; poolIndex: number } | null {
  const total = pool.length
  for (let offset = 0; offset < total; offset += 1) {
    const poolIndex = (cursor + offset) % total
    const entry = pool[poolIndex]
    if (attempted.has(entry.index)) continue
    if (!isKeyAvailable(entry.index)) continue
    return { entry, poolIndex }
  }
  return null
}

async function httpRequest(
  method: 'GET' | 'POST',
  path: string,
  apiKey: string,
  body?: Record<string, unknown>,
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<HttpResult> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(`${getBaseUrl()}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    })
    const rawText = await response.text()
    let payload: Record<string, unknown> | null = null
    try {
      payload = JSON.parse(rawText) as Record<string, unknown>
    } catch {
      payload = null
    }

    const retryAfterHeader = response.headers.get('retry-after')
    let retryAfterMs: number | null = null
    if (retryAfterHeader) {
      const seconds = Number(retryAfterHeader)
      if (Number.isFinite(seconds) && seconds > 0) {
        retryAfterMs = seconds * 1000
      } else {
        const dateMs = Date.parse(retryAfterHeader)
        if (!Number.isNaN(dateMs)) retryAfterMs = Math.max(0, dateMs - Date.now())
      }
    }

    return { ok: response.ok, status: response.status, payload, retryAfterMs }
  } catch (error) {
    return {
      ok: false,
      status: 0,
      payload: null,
      retryAfterMs: null,
      networkError:
        error instanceof DOMException && error.name === 'AbortError' ? 'timeout' : 'network',
    }
  } finally {
    clearTimeout(timeout)
  }
}

function extractErrorMessage(payload: Record<string, unknown> | null): string | null {
  if (!payload) return null
  const direct = payload.error
  if (typeof direct === 'string' && direct.trim()) return direct
  const data = payload.data
  if (data && typeof data === 'object') {
    const nested = (data as { error?: unknown }).error
    if (typeof nested === 'string' && nested.trim()) return nested
  }
  return null
}

const NON_RETRYABLE_ENDPOINT_PATTERN =
  /deprecated|discontinued|no longer (supported|available)|sunset|has been removed|use \/v\d|invalid endpoint|unknown endpoint|endpoint not found|misconfigur|not configured|not enabled|not supported|unsupported endpoint|configuration error/i

/**
 * Erros de endpoint descontinuado, rota inválida ou configuração não são
 * específicos de uma chave: rotacionar entre as seis contas seria inútil.
 */
function isNonRetryableError(status: number, message: string | null): boolean {
  if (status === 404 || status === 405 || status === 410 || status === 422) return true
  return NON_RETRYABLE_ENDPOINT_PATTERN.test(message ?? '')
}

function classifyHttpFailure(status: number, message: string | null): FailureKind | null {
  const lower = (message ?? '').toLowerCase()
  const creditSignal =
    lower.includes('credit') ||
    lower.includes('insufficient') ||
    lower.includes('quota') ||
    lower.includes('billing') ||
    lower.includes('payment')

  if (status === 401) return 'invalid'
  if (status === 402) return 'credit_exhausted'
  if (isNonRetryableError(status, message)) return null
  if (status === 403) return creditSignal ? 'credit_exhausted' : 'invalid'
  if (status === 429) return 'rate_limited'
  if (status === 408 || status >= 500) return 'unavailable'
  if (status === 400 && creditSignal) return 'credit_exhausted'
  return null
}

function parseCreditValue(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value)
  }
  return null
}

function describeFailure(kind: FailureKind): string {
  switch (kind) {
    case 'invalid':
      return 'chave inválida'
    case 'credit_exhausted':
      return 'créditos esgotados'
    case 'rate_limited':
      return 'limite de requisições atingido'
    case 'unavailable':
      return 'indisponibilidade temporária'
  }
}

function getEarliestRetryAt(pool: PoolKey[]): string | null {
  let earliest: number | null = null
  for (const entry of pool) {
    const health = keyHealth.get(entry.index)
    if (!health) continue
    if (health.cooldownUntil > Date.now()) {
      if (earliest === null || health.cooldownUntil < earliest) earliest = health.cooldownUntil
    }
  }
  return earliest !== null ? new Date(earliest).toISOString() : null
}

/**
 * Executa uma requisição Firecrawl com rotação automática entre as seis contas
 * configuradas (Vault ou ambiente). Em caso de créditos esgotados, limite de
 * requisições, chave inválida ou indisponibilidade temporária, a conta entra em
 * cooldown e a próxima conta disponível é usada. Chaves inválidas não são
 * repetidas indefinidamente.
 */
export async function firecrawlRequest<T>(
  path: string,
  body: Record<string, unknown>,
): Promise<{ data: T; keyIndex: number }> {
  const admin = getAdminClientOrNull()
  const pool = await loadPool(admin)
  if (pool.length === 0) {
    throw new HttpError(
      'Nenhuma chave Firecrawl configurada. Insira as chaves em Integrações (até seis contas).',
      503,
    )
  }

  const attempted = new Set<number>()
  const attempts: AttemptRecord[] = []
  let lastError: HttpError | null = null

  for (let step = 0; step < pool.length; step += 1) {
    const selected = selectKey(pool, attempted)
    if (!selected) break
    const { entry, poolIndex } = selected
    attempted.add(entry.index)

    const result = await httpRequest('POST', path, entry.key, body)
    cursor = (poolIndex + 1) % pool.length

    if (result.networkError) {
      const message =
        result.networkError === 'timeout'
          ? 'Tempo limite excedido ao chamar o Firecrawl.'
          : 'Falha de rede ao conectar ao Firecrawl.'
      markFailure(entry.index, 'unavailable', message)
      attempts.push({ keyIndex: entry.index, outcome: 'unavailable', message })
      lastError = new HttpError(message, 502)
      continue
    }

    if (result.ok && result.payload) {
      keyHealth.delete(entry.index)
      return { data: result.payload as T, keyIndex: entry.index }
    }

    if (result.ok && !result.payload) {
      const message = 'O Firecrawl retornou uma resposta inválida.'
      markFailure(entry.index, 'unavailable', message)
      attempts.push({
        keyIndex: entry.index,
        outcome: 'unavailable',
        httpStatus: result.status,
        message,
      })
      lastError = new HttpError(message, 502)
      continue
    }

    const apiMessage = extractErrorMessage(result.payload)
    const failureKind = classifyHttpFailure(result.status, apiMessage)

    if (!failureKind) {
      // Erro de requisição, configuração ou endpoint descontinuado: não é
      // específico da chave, então não rotaciona nem marca cooldown.
      const configurationError = isNonRetryableError(result.status, apiMessage)
      throw new HttpError(
        configurationError
          ? `Firecrawl: erro de configuração ou endpoint inválido/descontinuado${
              apiMessage ? ` — ${apiMessage}` : ` (HTTP ${result.status})`
            }. Nenhuma outra chave foi tentada.`
          : apiMessage
            ? `Requisição inválida para o Firecrawl: ${apiMessage}`
            : `O Firecrawl rejeitou a requisição (HTTP ${result.status}).`,
        result.status === 404 ? 404 : result.status === 410 ? 410 : 400,
        {
          keyIndex: entry.index,
          status: result.status,
          nonRetryable: true,
          configurationError,
        },
      )
    }

    markFailure(
      entry.index,
      failureKind,
      apiMessage ?? `HTTP ${result.status}`,
      result.retryAfterMs,
    )
    attempts.push({
      keyIndex: entry.index,
      outcome: failureKind,
      httpStatus: result.status,
      message: apiMessage ? apiMessage.slice(0, 200) : undefined,
    })

    lastError = new HttpError(
      `Firecrawl: ${describeFailure(failureKind)} na conta ${entry.index} (HTTP ${result.status}).`,
      failureKind === 'rate_limited' ? 429 : 502,
    )
  }

  const retryAt = getEarliestRetryAt(pool)
  if (attempts.length === 0) {
    throw new HttpError(
      'Todas as contas Firecrawl estão em cooldown ou temporariamente indisponíveis. Aguarde antes de tentar novamente.',
      503,
      { attempts, ...(retryAt ? { retryAt } : {}) },
    )
  }

  throw new HttpError(
    lastError?.message || 'Todas as contas Firecrawl disponíveis falharam.',
    lastError?.status ?? 503,
    { attempts, ...(retryAt ? { retryAt } : {}) },
  )
}

/**
 * Testa uma conta Firecrawl específica consultando o uso de créditos
 * (GET /v2/team/credit-usage — não consome créditos).
 */
export async function probeFirecrawlKey(apiKey: string): Promise<KeyTestResult> {
  const result = await httpRequest(
    'GET',
    '/v2/team/credit-usage',
    apiKey,
    undefined,
    PROBE_TIMEOUT_MS,
  )

  if (result.networkError) {
    return {
      status: 'unavailable',
      message:
        result.networkError === 'timeout'
          ? 'Tempo limite excedido ao conectar ao Firecrawl.'
          : 'Falha de rede ao conectar ao Firecrawl.',
    }
  }

  const apiMessage = extractErrorMessage(result.payload)

  if (result.ok) {
    if (result.payload && result.payload.success === false) {
      return {
        status: 'unavailable',
        message: apiMessage ?? 'O Firecrawl respondeu sem sucesso ao teste de conexão.',
        httpStatus: result.status,
      }
    }

    const rawData = result.payload?.data
    const data =
      rawData && typeof rawData === 'object' && !Array.isArray(rawData)
        ? (rawData as Record<string, unknown>)
        : (result.payload ?? {})
    const rawCredits = data.remainingCredits ?? data.remaining_credits
    const rawPlanCredits = data.planCredits ?? data.plan_credits
    const credits = parseCreditValue(rawCredits)
    const planCredits = parseCreditValue(rawPlanCredits)

    return {
      status: 'ok',
      message:
        credits !== null
          ? `Conexão com o Firecrawl estabelecida. Créditos restantes: ${credits}.`
          : 'Conexão com o Firecrawl estabelecida.',
      httpStatus: result.status,
      details: { remainingCredits: credits, planCredits },
    }
  }

  const lowerMessage = (apiMessage ?? '').toLowerCase()
  const missingCreditInfo =
    result.status === 404 &&
    (lowerMessage.includes('could not find credit usage') ||
      lowerMessage.includes('credit usage information'))
  if (missingCreditInfo && !NON_RETRYABLE_ENDPOINT_PATTERN.test(lowerMessage)) {
    return {
      status: 'ok',
      message: 'Conexão estabelecida. O Firecrawl não retornou dados de créditos para esta conta.',
      httpStatus: 404,
      details: { remainingCredits: null, planCredits: null },
    }
  }

  const failureKind = classifyHttpFailure(result.status, apiMessage)
  if (!failureKind) {
    const configurationError = isNonRetryableError(result.status, apiMessage)
    return {
      status: 'configuration_error',
      message: configurationError
        ? apiMessage
          ? `Erro de configuração do Firecrawl: ${apiMessage}`
          : `Firecrawl retornou erro de configuração ou endpoint inválido/descontinuado (HTTP ${result.status}).`
        : apiMessage
          ? `Resposta inesperada do Firecrawl: ${apiMessage}`
          : `Resposta inesperada do Firecrawl (HTTP ${result.status}).`,
      httpStatus: result.status,
    }
  }
  if (failureKind === 'invalid') {
    return {
      status: 'invalid',
      message: 'Chave recusada pelo Firecrawl. Verifique se a conta/chave está correta.',
      httpStatus: result.status,
    }
  }
  if (failureKind === 'credit_exhausted') {
    return {
      status: 'credit_exhausted',
      message: 'Chave reconhecida, mas a conta está sem créditos disponíveis.',
      httpStatus: result.status,
    }
  }
  if (failureKind === 'rate_limited') {
    return {
      status: 'rate_limited',
      message: 'Limite de requisições do Firecrawl atingido para esta conta. Aguarde para testar novamente.',
      httpStatus: result.status,
    }
  }
  if (failureKind === 'unavailable' || result.status >= 500 || result.status === 408) {
    return {
      status: 'unavailable',
      message: `Firecrawl indisponível no momento (HTTP ${result.status}).`,
      httpStatus: result.status,
    }
  }

  return {
    status: 'unavailable',
    message: apiMessage
      ? `Resposta inesperada do Firecrawl: ${apiMessage}`
      : `Resposta inesperada do Firecrawl (HTTP ${result.status}).`,
    httpStatus: result.status,
  }
}
