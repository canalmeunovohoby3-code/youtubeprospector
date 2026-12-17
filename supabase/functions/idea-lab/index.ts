import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import { requireUser } from '../_shared/auth.ts'
import { buildSystemPrompt, getAgent } from '../_shared/agents.ts'
import { deepseekChat } from '../_shared/deepseek.ts'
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
  clampInt,
  cleanNumber,
  cleanStringList,
  cleanText,
  competitorInsightsContext,
  loadChannelContext,
  parseModelJsonObject,
  recentResearchContext,
} from '../_shared/studioHelpers.ts'

const IDEA_SCHEMA = `{
  "ideas": [
    {
      "title": "título curto da ideia",
      "hook": "gancho de abertura",
      "angle": "ângulo ou abordagem diferenciada",
      "rationale": "por que é promissora, citando apenas evidências reais do contexto",
      "potential_score": 70,
      "differentiation": "diferenciação em relação ao que já existe",
      "audience": "público-alvo específico",
      "interest": "por que o público se interessaria",
      "suggested_titles": ["título sugerido"],
      "approaches": ["abordagem possível"],
      "evidence": ["evidência real do contexto, sem inventar dados"],
      "grounded_in": ["id de pesquisa ou canal usado como base"]
    }
  ]
}`

function buildContextPrompt(context: {
  topic: string | null
  channel: unknown
  research: unknown[]
  competitors: unknown[]
}): string {
  return `Contexto real disponível na plataforma:
${JSON.stringify(context, null, 2)}

Regras obrigatórias:
- Utilize somente os dados reais fornecidos no contexto e o tema informado pelo usuário.
- Nunca invente métricas, números, canais, vídeos, tendências ou fontes. Se os dados de mercado forem insuficientes, declare essa limitação na justificativa e nas evidências (lista vazia).
- Em "evidence" e "grounded_in", cite apenas IDs, títulos ou URLs presentes no contexto.
- Sugira ideias originais e específicas, com título, gancho, ângulo, público e potencial.`
}

function normalizePotentialScore(value: unknown): number {
  const raw = cleanNumber(value)
  if (raw === null) return 0
  // Aceita escala 0-10 (quando o modelo a utiliza) e normaliza para 0-100.
  const normalized = raw <= 10 ? raw * 10 : raw
  return clampInt(normalized, 0, 100, 0)
}

function normalizeAnalysis(raw: Record<string, unknown>) {
  return {
    differentiation: cleanText(raw.differentiation, 1200),
    audience: cleanText(raw.audience, 800),
    interest: cleanText(raw.interest, 1200),
    suggested_titles: cleanStringList(raw.suggested_titles, 8, 220),
    approaches: cleanStringList(raw.approaches, 8, 500),
    evidence: cleanStringList(raw.evidence, 10, 500),
    grounded_in: cleanStringList(raw.grounded_in, 10, 220),
    risks: cleanStringList(raw.risks, 6, 400),
  }
}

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

    if (action === 'generate') {
      const topicRaw = typeof body.topic === 'string' ? body.topic.trim() : ''
      if (topicRaw.length > 160) {
        throw new HttpError('O tema excede o limite de 160 caracteres.', 400)
      }
      const channelId =
        typeof body.channel_id === 'string' && body.channel_id.trim()
          ? body.channel_id.trim()
          : null
      const limit = clampInt(body.limit, 1, 6, 4)

      const channel = await loadChannelContext(auth.client, channelId)
      const [research, competitors] = await Promise.all([
        recentResearchContext(auth.client, 3),
        competitorInsightsContext(auth.client, 3),
      ])

      if (topicRaw.length < 2 && research.length === 0 && competitors.length === 0) {
        throw new HttpError(
          'Informe um tema com pelo menos 2 caracteres ou execute antes uma pesquisa no Radar/coleta de concorrentes para servir de contexto real.',
          400,
        )
      }

      const systemPrompt = `${buildSystemPrompt(getAgent('idea-generator'), 'json')}

Você está gerando ideias no Laboratório de Ideias do YouTube Prospector.
Produza no máximo ${limit} ideias no schema JSON:
${IDEA_SCHEMA}
"potential_score" deve ser um número inteiro de 0 a 100 (estimativa baseada apenas nas evidências reais fornecidas; use valores menores quando os dados forem insuficientes).
Seja conciso (no máximo 2 frases por campo textual).`

      const result = await deepseekChat({
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: buildContextPrompt({
              topic: topicRaw || null,
              channel,
              research,
              competitors,
            }),
          },
        ],
        responseFormat: 'json',
        temperature: 0.6,
        maxTokens: 3000,
      })

      const parsed = parseModelJsonObject(result.content)
      const rawIdeas = Array.isArray(parsed.ideas)
        ? parsed.ideas.filter(
            (item): item is Record<string, unknown> =>
              typeof item === 'object' && item !== null && !Array.isArray(item),
          )
        : []
      if (rawIdeas.length === 0) {
        throw new HttpError('O DeepSeek não retornou ideias válidas.', 502)
      }

      const researchIds = research
        .map((item) => (item as { id?: unknown }).id)
        .filter((id): id is string => typeof id === 'string')
      const latestResearchId = researchIds[0] ?? null
      const source = research.length > 0 ? 'ai_research' : 'ai_opportunity'
      const rows = rawIdeas
        .map((raw) => {
          const title = cleanText(raw.title, 220)
          if (!title) return null
          const analysis = normalizeAnalysis(raw)
          const potential = normalizePotentialScore(raw.potential_score)
          return {
            user_id: auth.user.id,
            channel_id: channelId,
            research_run_id: latestResearchId,
            title,
            hook: cleanText(raw.hook, 600) || null,
            angle: cleanText(raw.angle, 1200) || null,
            rationale: cleanText(raw.rationale, 1500) || null,
            opportunity_score: potential,
            status: 'backlog' as const,
            source,
            is_favorite: false,
            analysis: {
              ...analysis,
              potential_score: potential,
              generated_at: new Date().toISOString(),
              model: result.model,
              context_summary: {
                topic: topicRaw || null,
                research_ids: researchIds,
                competitor_channels: competitors
                  .map((item) => (item as { channel_title?: unknown }).channel_title)
                  .filter((title): title is string => typeof title === 'string'),
              },
            },
          }
        })
        .filter((row): row is NonNullable<typeof row> => row !== null)
        .slice(0, limit)

      if (rows.length === 0) {
        throw new HttpError('Nenhuma ideia válida pôde ser extraída da resposta do DeepSeek.', 502)
      }

      const { data: inserted, error: insertError } = await auth.client
        .from('content_ideas')
        .insert(rows)
        .select('*')
      if (insertError || !inserted) {
        throw new HttpError('Não foi possível salvar as ideias geradas.', 500)
      }

      await logOperation(auth.client, {
        userId: auth.user.id,
        action: 'idea.generated',
        entityType: 'content_idea',
        entityId: (inserted[0] as { id?: string } | undefined)?.id ?? null,
        status: 'success',
        detail: {
          count: inserted.length,
          source,
          research_context: research.length,
          competitor_context: competitors.length,
          model: result.model,
        },
      })

      return jsonResponse({ ideas: inserted, model: result.model })
    }

    if (action === 'analyze') {
      const ideaId = typeof body.idea_id === 'string' ? body.idea_id.trim() : ''
      if (!ideaId) throw new HttpError('Informe o idea_id.', 400)
      const { data: idea, error: ideaError } = await auth.client
        .from('content_ideas')
        .select('*')
        .eq('id', ideaId)
        .maybeSingle()
      if (ideaError) throw new HttpError('Não foi possível carregar a ideia.', 500)
      if (!idea) throw new HttpError('Ideia não encontrada.', 404)

      const channel = await loadChannelContext(
        auth.client,
        (idea.channel_id as string | null) ?? null,
      )
      const [research, competitors] = await Promise.all([
        recentResearchContext(auth.client, 3),
        competitorInsightsContext(auth.client, 3),
      ])

      const systemPrompt = `${buildSystemPrompt(getAgent('idea-generator'), 'json')}

Você está analisando uma ideia existente no Laboratório de Ideias.
Avalie potencial, diferenciação, público, interesse, títulos e abordagens usando SOMENTE os dados reais do contexto. Se não houver evidência de mercado suficiente, deixe isso explícito.
Retorne exclusivamente JSON com:
{
  "rationale": "justificativa revisada",
  "potential_score": 70,
  "differentiation": "diferenciação",
  "audience": "público",
  "interest": "interesse",
  "suggested_titles": ["título"],
  "approaches": ["abordagem"],
  "evidence": ["evidência real do contexto"],
  "grounded_in": ["id de pesquisa ou canal"],
  "risks": ["risco ou lacuna de dados"]
}
"potential_score" deve ser um número inteiro de 0 a 100 (estimativa baseada apenas nas evidências reais fornecidas; use valores menores quando os dados forem insuficientes).`

      const result = await deepseekChat({
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: buildContextPrompt({
              topic: null,
              channel,
              research,
              competitors,
            }) + `\n\nIdeia a analisar:\n${JSON.stringify(
              {
                title: idea.title,
                hook: idea.hook,
                angle: idea.angle,
                rationale: idea.rationale,
              },
              null,
              2,
            )}`,
          },
        ],
        responseFormat: 'json',
        temperature: 0.4,
        maxTokens: 2200,
      })

      const parsed = parseModelJsonObject(result.content)
      const analysis = normalizeAnalysis(parsed)
      const potential = normalizePotentialScore(parsed.potential_score)
      const updatedRationale = cleanText(parsed.rationale, 1500)
      const researchIds = research
        .map((item) => (item as { id?: unknown }).id)
        .filter((id): id is string => typeof id === 'string')

      const { data: updated, error: updateError } = await auth.client
        .from('content_ideas')
        .update({
          rationale: updatedRationale || idea.rationale,
          opportunity_score: potential,
          analysis: {
            ...analysis,
            potential_score: potential,
            analyzed_at: new Date().toISOString(),
            model: result.model,
            context_summary: {
              research_ids: researchIds,
              competitor_channels: competitors
                .map((item) => (item as { channel_title?: unknown }).channel_title)
                .filter((title): title is string => typeof title === 'string'),
            },
          },
          updated_at: new Date().toISOString(),
        })
        .eq('id', ideaId)
        .select('*')
        .single()
      if (updateError || !updated) {
        throw new HttpError('Não foi possível salvar a análise da ideia.', 500)
      }

      await logOperation(auth.client, {
        userId: auth.user.id,
        action: 'idea.analyzed',
        entityType: 'content_idea',
        entityId: ideaId,
        status: 'success',
        detail: { model: result.model, research_context: research.length },
      })

      return jsonResponse({ idea: updated, model: result.model })
    }

    throw new HttpError('Ação inválida. Use "generate" ou "analyze".', 400)
  } catch (error) {
    if (error instanceof HttpError) {
      return errorResponse(error.message, error.status, error.details)
    }
    console.error('idea-lab: erro inesperado', sanitizeErrorMessage(error))
    if (client && userId) {
      await logOperation(client, {
        userId,
        action: `idea_lab.${action}`,
        entityType: 'content_idea',
        status: 'error',
        detail: { error: sanitizeErrorMessage(error).slice(0, 300) },
      })
    }
    return errorResponse('Erro interno ao processar ideias com o DeepSeek.', 500)
  }
})
