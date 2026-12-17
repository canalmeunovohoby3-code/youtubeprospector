import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import { requireUser } from '../_shared/auth.ts'
import { buildSystemPrompt, getAgent } from '../_shared/agents.ts'
import { deepseekChat, resolveDeepSeekModel } from '../_shared/deepseek.ts'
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

const MAX_CONTEXT_BYTES = 60_000

Deno.serve(async (req) => {
  const preflight = handleOptions(req)
  if (preflight) return preflight
  if (req.method !== 'POST') return methodNotAllowed()

  let userId: string | null = null
  let client: SupabaseClient | null = null
  let agentId = 'unknown'

  try {
    const auth = await requireUser(req)
    userId = auth.user.id
    client = auth.client

    const body = await readJsonBody(req)
    agentId = typeof body.agent === 'string' ? body.agent.trim() : ''
    const agent = getAgent(agentId)

    const input = typeof body.input === 'string' ? body.input.trim() : ''
    if (!input) {
      throw new HttpError('O campo "input" é obrigatório e deve conter a instrução para o agente.', 400)
    }
    if (input.length > 50_000) {
      throw new HttpError('O campo "input" excede o limite de 50.000 caracteres.', 413)
    }

    const model = resolveDeepSeekModel(typeof body.model === 'string' ? body.model : null)
    const responseFormat = body.responseFormat === 'json' ? 'json' : 'text'

    let contextBlock: string | null = null
    if (body.context !== undefined && body.context !== null) {
      const serialized = JSON.stringify(body.context, null, 2)
      if (!serialized) {
        throw new HttpError('O contexto fornecido não pôde ser serializado.', 400)
      }
      if (serialized.length > MAX_CONTEXT_BYTES) {
        throw new HttpError('O contexto excede o limite de ~60 KB.', 413)
      }
      contextBlock = `Contexto estruturado (dados reais fornecidos pela plataforma):\n${serialized}`
    }

    const messages = [
      { role: 'system' as const, content: buildSystemPrompt(agent, responseFormat) },
      ...(contextBlock ? [{ role: 'user' as const, content: contextBlock }] : []),
      { role: 'user' as const, content: input },
    ]

    const startedAt = Date.now()
    try {
      const result = await deepseekChat({
        messages,
        model,
        temperature: agent.defaultTemperature,
        responseFormat,
      })

      if (client && userId) {
        await logOperation(client, {
          userId,
          action: `ai_agent.${agent.id}`,
          entityType: 'agent',
          status: 'success',
          detail: {
            agent: agent.id,
            model: result.model,
            duration_ms: Date.now() - startedAt,
            total_tokens: result.usage?.total_tokens ?? null,
          },
        })
      }

      return jsonResponse({
        agent: agent.id,
        agentName: agent.name,
        model: result.model,
        content: result.content,
        usage: result.usage
          ? {
              prompt_tokens: result.usage.prompt_tokens ?? 0,
              completion_tokens: result.usage.completion_tokens ?? 0,
              total_tokens: result.usage.total_tokens ?? 0,
            }
          : null,
      })
    } catch (innerError) {
      if (client && userId) {
        await logOperation(client, {
          userId,
          action: `ai_agent.${agent.id}`,
          entityType: 'agent',
          status: 'error',
          detail: {
            agent: agent.id,
            model,
            duration_ms: Date.now() - startedAt,
            error: sanitizeErrorMessage(innerError).slice(0, 500),
          },
        })
      }
      throw innerError
    }
  } catch (error) {
    if (error instanceof HttpError) {
      return errorResponse(error.message, error.status, error.details)
    }
    console.error('ai-agent: erro inesperado', error)
    return errorResponse('Erro interno ao executar o agente.', 500)
  }
})
