import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import { HttpError } from './http.ts'
import type { KeyTestResult } from './keyTest.ts'
import {
  DEEPSEEK_SECRET_NAME,
  getAdminClientOrNull,
  resolveIntegrationKey,
  type KeySource,
} from './secrets.ts'

export type DeepSeekRole = 'system' | 'user' | 'assistant'

export type DeepSeekMessage = {
  role: DeepSeekRole
  content: string
}

export const ALLOWED_DEEPSEEK_MODELS = ['deepseek-chat', 'deepseek-reasoner'] as const
export type DeepSeekModel = (typeof ALLOWED_DEEPSEEK_MODELS)[number]

export type DeepSeekUsage = {
  prompt_tokens?: number
  completion_tokens?: number
  total_tokens?: number
}

export type DeepSeekChatOptions = {
  messages: DeepSeekMessage[]
  model?: string | null
  temperature?: number
  maxTokens?: number
  responseFormat?: 'text' | 'json'
  timeoutMs?: number
}

export type DeepSeekResult = {
  content: string
  model: string
  usage: DeepSeekUsage | null
  finishReason: string | null
}

function getBaseUrl(): string {
  return (Deno.env.get('DEEPSEEK_BASE_URL')?.trim() || 'https://api.deepseek.com').replace(
    /\/+$/,
    '',
  )
}

export function getDefaultDeepSeekModel(): string {
  return Deno.env.get('DEEPSEEK_MODEL')?.trim() || 'deepseek-chat'
}

export function resolveDeepSeekModel(requested?: string | null): DeepSeekModel {
  const candidate = (requested?.trim() || getDefaultDeepSeekModel()).toLowerCase()
  if ((ALLOWED_DEEPSEEK_MODELS as readonly string[]).includes(candidate)) {
    return candidate as DeepSeekModel
  }
  throw new HttpError(
    `Modelo DeepSeek não permitido: "${candidate}". Use deepseek-chat ou deepseek-reasoner.`,
    400,
  )
}

export async function getDeepSeekKeyStatus(
  admin: SupabaseClient | null,
): Promise<{ configured: boolean; source: KeySource | null }> {
  const resolved = await resolveIntegrationKey(admin, DEEPSEEK_SECRET_NAME, 'DEEPSEEK_API_KEY')
  return { configured: Boolean(resolved), source: resolved?.source ?? null }
}

/**
 * Testa uma API Key específica da DeepSeek usando GET /models (sem consumir tokens).
 * Nunca lança erro para falhas de conexão: retorna um resultado descritivo.
 */
export async function probeDeepSeekKey(apiKey: string): Promise<KeyTestResult> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 20_000)
  try {
    const response = await fetch(`${getBaseUrl()}/models`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    })

    let payload: Record<string, unknown> | null = null
    try {
      payload = (await response.json()) as Record<string, unknown>
    } catch {
      payload = null
    }

    if (response.ok) {
      const rawModels = Array.isArray(payload?.data)
        ? (payload?.data as Array<{ id?: unknown }>)
        : []
      const models = rawModels
        .map((model) => model.id)
        .filter((id): id is string => typeof id === 'string' && id.length > 0)
      return {
        status: 'ok',
        message: 'Conexão com a DeepSeek estabelecida com sucesso.',
        httpStatus: response.status,
        details: { models: models.slice(0, 10) },
      }
    }

    if (response.status === 401 || response.status === 403) {
      return {
        status: 'invalid',
        message: 'Chave recusada pela DeepSeek. Verifique se a API Key está correta.',
        httpStatus: response.status,
      }
    }
    if (response.status === 402) {
      return {
        status: 'credit_exhausted',
        message: 'A conta DeepSeek está sem saldo disponível (HTTP 402).',
        httpStatus: response.status,
      }
    }
    if (response.status === 429) {
      return {
        status: 'rate_limited',
        message: 'Limite de requisições da DeepSeek atingido (HTTP 429). Aguarde para testar novamente.',
        httpStatus: response.status,
      }
    }
    if (response.status >= 500) {
      return {
        status: 'unavailable',
        message: `DeepSeek indisponível no momento (HTTP ${response.status}).`,
        httpStatus: response.status,
      }
    }
    return {
      status: 'unavailable',
      message: `Resposta inesperada da DeepSeek (HTTP ${response.status}).`,
      httpStatus: response.status,
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      return { status: 'unavailable', message: 'Tempo limite excedido ao conectar à DeepSeek.' }
    }
    return { status: 'unavailable', message: 'Falha de rede ao conectar à DeepSeek.' }
  } finally {
    clearTimeout(timeout)
  }
}

/**
 * Cliente server-side da DeepSeek (API compatível com OpenAI Chat Completions).
 * A chave é resolvida do Vault ou do ambiente do servidor e nunca sai do backend.
 */
export async function deepseekChat(options: DeepSeekChatOptions): Promise<DeepSeekResult> {
  const admin = getAdminClientOrNull()
  const resolved = await resolveIntegrationKey(admin, DEEPSEEK_SECRET_NAME, 'DEEPSEEK_API_KEY')
  if (!resolved) {
    throw new HttpError(
      'Nenhuma chave DeepSeek configurada. Insira a API Key em Integrações ou defina DEEPSEEK_API_KEY nos secrets do Supabase.',
      503,
    )
  }

  const model = resolveDeepSeekModel(options.model)
  const baseUrl = getBaseUrl()
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 120_000)

  const payload: Record<string, unknown> = {
    model,
    messages: options.messages,
    temperature: options.temperature ?? 0.4,
    stream: false,
  }
  if (typeof options.maxTokens === 'number' && options.maxTokens > 0) {
    payload.max_tokens = Math.min(options.maxTokens, 8192)
  }
  if (options.responseFormat === 'json') {
    payload.response_format = { type: 'json_object' }
  }

  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resolved.key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })

    const rawText = await response.text()
    let data: Record<string, unknown> | null = null
    try {
      data = JSON.parse(rawText) as Record<string, unknown>
    } catch {
      data = null
    }

    if (!response.ok) {
      const apiMessage = (
        data as { error?: { message?: string } } | null
      )?.error?.message
      if (response.status === 401) {
        throw new HttpError(
          'A DeepSeek recusou a chave de API (401). Verifique a API Key em Integrações.',
          502,
        )
      }
      if (response.status === 402) {
        throw new HttpError('A conta DeepSeek está sem saldo disponível (402).', 502)
      }
      if (response.status === 429) {
        throw new HttpError(
          'Limite de requisições da DeepSeek atingido (429). Tente novamente em instantes.',
          429,
        )
      }
      if (response.status === 400 || response.status === 422) {
        throw new HttpError(
          apiMessage ? `Requisição inválida para a DeepSeek: ${apiMessage}` : 'Requisição inválida para a DeepSeek.',
          400,
        )
      }
      throw new HttpError(
        apiMessage ? `Erro da DeepSeek: ${apiMessage}` : `Erro da DeepSeek (HTTP ${response.status}).`,
        502,
      )
    }

    const choices = (
      data as {
        choices?: Array<{
          message?: { content?: string | null }
          finish_reason?: string | null
        }>
      } | null
    )?.choices
    const content = choices?.[0]?.message?.content
    if (typeof content !== 'string' || content.trim().length === 0) {
      throw new HttpError('A DeepSeek retornou uma resposta vazia.', 502)
    }
    const finishReason =
      typeof choices?.[0]?.finish_reason === 'string' ? choices[0].finish_reason : null

    const usage = (data as { usage?: DeepSeekUsage } | null)?.usage ?? null
    const resolvedModel = (data as { model?: string } | null)?.model || model

    return {
      content,
      model: resolvedModel,
      usage: usage
        ? {
            prompt_tokens: Number(usage.prompt_tokens ?? 0),
            completion_tokens: Number(usage.completion_tokens ?? 0),
            total_tokens: Number(usage.total_tokens ?? 0),
          }
        : null,
      finishReason,
    }
  } catch (error) {
    if (error instanceof HttpError) throw error
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new HttpError('Tempo limite excedido ao aguardar a DeepSeek.', 504)
    }
    throw new HttpError('Falha de rede ao conectar à DeepSeek.', 502)
  } finally {
    clearTimeout(timeout)
  }
}
