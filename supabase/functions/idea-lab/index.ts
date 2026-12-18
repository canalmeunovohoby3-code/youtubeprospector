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
  isObject,
  loadChannelContext,
  parseModelJsonObject,
  recentIdeasContext,
  recentResearchContext,
} from '../_shared/studioHelpers.ts'

const IDEA_SCHEMA = `{
  "ideas": [
    {
      "title": "título provisório curto e original",
      "premise": "premissa da história em 1 a 2 frases",
      "hook": "gancho de abertura",
      "angle": "ângulo ou abordagem diferenciada",
      "development_summary": "resumo do desenvolvimento da história em até 4 frases",
      "rationale": "por que é promissora, citando apenas evidências reais do contexto",
      "potential_score": 70,
      "score_justification": "justificativa objetiva da nota de potencial",
      "differentiation": "diferencial da ideia em relação ao que já existe",
      "curiosity_retention": "potencial de curiosidade e retenção",
      "strengths": ["ponto forte da ideia"],
      "production_challenges": ["possível dificuldade de produção"],
      "audience": "público-alvo específico",
      "interest": "por que o público se interessaria",
      "suggested_titles": ["título alternativo"],
      "approaches": ["abordagem possível"],
      "evidence": ["evidência real do contexto, sem inventar dados"],
      "grounded_in": ["id de pesquisa ou canal usado como base"],
      "risks": ["risco ou lacuna de dados"]
    }
  ]
}`

function buildContextPrompt(context: {
  topic: string | null
  channel: unknown
  research: unknown[]
  competitors: unknown[]
  existing_ideas?: unknown[]
}): string {
  return `Contexto real disponível na plataforma:
${JSON.stringify(context, null, 2)}

Regras obrigatórias:
- Utilize somente os dados reais fornecidos no contexto e o tema informado pelo usuário.
- Nunca invente métricas, números, canais, vídeos, tendências ou fontes. Se os dados de mercado forem insuficientes, declare essa limitação na justificativa e nas evidências (lista vazia).
- Em "evidence" e "grounded_in", cite apenas IDs, títulos ou URLs presentes no contexto.
- Se "channel.channel_profile.confidence" for "baixa", trate nicho/subnichos como hipótese e não apresente certezas.
- Respeite rigorosamente a identidade editorial do canal presente em "channel" (channel_profile, identity_declared, identity_observed, identity_inferred, editorial_identity, editorial_pillars, narrative_visual_characteristics, audience, tone, pillars, notes). Quando houver identidade declarada e amostra pequena de vídeos, priorize a identidade declarada.
- Não repita títulos, premissas ou ângulos das ideias existentes listadas em "existing_ideas"; proponha ideias originais e suficientemente diferentes.
- Sugira ideias originais e específicas, com título, premissa, gancho, desenvolvimento, diferencial, pontos fortes, dificuldades de produção, público e potencial justificado.`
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
    premise: cleanText(raw.premise, 1200),
    development_summary: cleanText(raw.development_summary, 2400),
    differentiation: cleanText(raw.differentiation, 1200),
    curiosity_retention: cleanText(raw.curiosity_retention, 1200),
    score_justification: cleanText(raw.score_justification, 1200),
    strengths: cleanStringList(raw.strengths, 6, 300),
    production_challenges: cleanStringList(raw.production_challenges, 6, 400),
    audience: cleanText(raw.audience, 800),
    interest: cleanText(raw.interest, 1200),
    suggested_titles: cleanStringList(raw.suggested_titles, 8, 220),
    approaches: cleanStringList(raw.approaches, 8, 500),
    evidence: cleanStringList(raw.evidence, 10, 500),
    grounded_in: cleanStringList(raw.grounded_in, 10, 220),
    risks: cleanStringList(raw.risks, 6, 400),
  }
}

function normalizeTitleKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function normalizeReferenceAnalysis(raw: unknown) {
  if (!isObject(raw)) {
    return {
      premise: '',
      concept: '',
      need_emotion: '',
      differential: '',
      performance_hypothesis: '',
      market_opportunity: '',
    }
  }
  return {
    premise: cleanText(raw.premise, 800),
    concept: cleanText(raw.concept, 800),
    need_emotion: cleanText(raw.need_emotion, 800),
    differential: cleanText(raw.differential, 800),
    performance_hypothesis: cleanText(raw.performance_hypothesis, 1000),
    market_opportunity: cleanText(raw.market_opportunity, 1000),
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
      const [research, competitors, existingIdeas] = await Promise.all([
        recentResearchContext(auth.client, 3),
        competitorInsightsContext(auth.client, 3),
        recentIdeasContext(auth.client, channelId, 8),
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
              existing_ideas: existingIdeas,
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
                channel_profile_used: Boolean(channel.channel_profile),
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

    if (action === 'from_reference') {
      const researchRunId = cleanText(body.research_run_id, 80)
      const videoId = cleanText(body.video_id, 80)
      if (!researchRunId || !videoId) {
        throw new HttpError('Informe research_run_id e video_id do vídeo de referência.', 400)
      }
      const { data: researchRun, error: researchError } = await auth.client
        .from('research_runs')
        .select('id,kind,query,result,channel_id,created_at')
        .eq('id', researchRunId)
        .maybeSingle()
      if (researchError) throw new HttpError('Não foi possível carregar a pesquisa de origem.', 500)
      if (!researchRun) throw new HttpError('Pesquisa de origem não encontrada.', 404)
      const runResult = isObject(researchRun.result) ? researchRun.result : {}
      const rawVideos: Record<string, unknown>[] = []
      const pushVideo = (value: unknown) => {
        if (!isObject(value)) return
        if (rawVideos.some((item) => item.video_id === value.video_id)) return
        rawVideos.push(value)
      }
      if (Array.isArray(runResult.videos)) for (const video of runResult.videos) pushVideo(video)
      if (Array.isArray(runResult.outliers)) for (const video of runResult.outliers) pushVideo(video)
      if (Array.isArray(runResult.channels)) {
        for (const channelEntry of runResult.channels) {
          if (isObject(channelEntry) && Array.isArray(channelEntry.videos)) {
            for (const video of channelEntry.videos) pushVideo(video)
          }
        }
      }
      const rawVideo = rawVideos.find((video) => cleanText(video.video_id, 80) === videoId)
      if (!rawVideo) {
        throw new HttpError('Vídeo de referência não encontrado nos resultados da pesquisa informada.', 404)
      }
      const referenceTitle = cleanText(rawVideo.title, 300)
      if (!referenceTitle) throw new HttpError('O vídeo de referência não possui título válido.', 400)
      const referenceChannel = isObject(rawVideo.channel) ? rawVideo.channel : {}
      const referenceChannelTitle =
        cleanText(rawVideo.channel_title, 200) ||
        cleanText(referenceChannel.title, 200) ||
        'Canal de referência'
      const reference = {
        research_run_id: researchRunId,
        research_kind: cleanText(researchRun.kind, 60),
        research_query: cleanText(researchRun.query, 200),
        video_id: videoId,
        title: referenceTitle,
        url:
          cleanText(rawVideo.url, 500) || `https://www.youtube.com/watch?v=${videoId}`,
        thumbnail_url: cleanText(rawVideo.thumbnail_url, 500) || null,
        channel_id: cleanText(rawVideo.channel_id, 80) || null,
        channel_title: referenceChannelTitle,
        channel_url: cleanText(rawVideo.channel_url, 500) || null,
        subscriber_count: cleanNumber(rawVideo.subscriber_count),
        hidden_subscriber_count: rawVideo.hidden_subscriber_count === true,
        view_count: cleanNumber(rawVideo.view_count),
        like_count: cleanNumber(rawVideo.like_count),
        comment_count: cleanNumber(rawVideo.comment_count),
        published_at: cleanText(rawVideo.published_at, 60) || null,
        duration_seconds: cleanNumber(rawVideo.duration_seconds),
        description: cleanText(rawVideo.description, 1800) || null,
        views_per_subscriber: cleanNumber(rawVideo.views_per_subscriber),
        performance_vs_channel_sample: cleanNumber(rawVideo.performance_vs_channel_sample),
        channel_stage: cleanText(rawVideo.channel_stage, 40) || null,
        growth_status: cleanText(rawVideo.growth_status, 40) || null,
        views_per_day: cleanNumber(rawVideo.views_per_day),
        video_age_days: cleanNumber(rawVideo.video_age_days),
        outlier: rawVideo.outlier === true,
        outlier_reasons: cleanStringList(rawVideo.outlier_reasons, 6, 400),
        niche: cleanText(rawVideo.niche, 160) || null,
        subniche: cleanText(rawVideo.subniche, 160) || null,
        strengths: cleanStringList(rawVideo.strengths, 4, 200),
        attention_reason: cleanText(rawVideo.attention_reason, 500) || null,
      }

      // A ideia deve respeitar a identidade do canal PRÓPRIO do usuário.
      // O channel_id recebido pode apontar para um canal de referência/concorrente usado no Radar.
      const requestedChannelId = cleanText(body.channel_id, 80)
      let requestedChannel: { id: string; is_owned: boolean } | null = null
      if (requestedChannelId) {
        const { data: requested } = await auth.client
          .from('channels')
          .select('id,is_owned')
          .eq('id', requestedChannelId)
          .maybeSingle()
        if (requested?.id) {
          requestedChannel = {
            id: requested.id as string,
            is_owned: requested.is_owned === true,
          }
        }
      }
      const runChannelId =
        typeof researchRun.channel_id === 'string' ? researchRun.channel_id : ''
      let resolvedChannelId = requestedChannel?.is_owned ? requestedChannel.id : ''
      if (!resolvedChannelId) {
        const { data: ownedChannel } = await auth.client
          .from('channels')
          .select('id')
          .eq('is_owned', true)
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle()
        if (ownedChannel?.id) resolvedChannelId = ownedChannel.id as string
      }
      if (!resolvedChannelId && requestedChannel) resolvedChannelId = requestedChannel.id
      if (!resolvedChannelId && runChannelId) resolvedChannelId = runChannelId
      if (!resolvedChannelId) {
        const { data: anyChannel } = await auth.client
          .from('channels')
          .select('id')
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle()
        if (anyChannel?.id) resolvedChannelId = anyChannel.id as string
      }
      const channel = resolvedChannelId
        ? await loadChannelContext(auth.client, resolvedChannelId)
        : null
      const [research, competitors, existingIdeas] = await Promise.all([
        recentResearchContext(auth.client, 3),
        competitorInsightsContext(auth.client, 3),
        recentIdeasContext(auth.client, resolvedChannelId || null, 8),
      ])
      const compactResearch = research
        .filter((item) => (item as { id?: unknown }).id !== researchRunId)
        .slice(0, 2)

      const baseSystemPrompt = `${buildSystemPrompt(getAgent('idea-generator'), 'json')}

Você está no Laboratório de Ideias do YouTube Prospector e recebeu UM VÍDEO DE REFERÊNCIA do Radar de Mercado.
O vídeo original serve APENAS como referência de mercado.

REGRA FUNDAMENTAL — NÃO COPIAR:
- Não copie o título, roteiro, personagens, thumbnail, desenvolvimento narrativo específico nem a estrutura criativa particular do vídeo de referência.
- Compreenda a oportunidade e crie uma ideia ORIGINAL e INDEPENDENTE, suficientemente desenvolvida para seguir para produção.
- Você pode usar o mesmo tipo de gatilho emocional/curiosidade de forma transformada, mas com premissa, personagem, situação e desenvolvimento próprios.

IDENTIDADE DO CANAL:
- Se channel.channel_profile.confidence for "baixa" (ou o perfil for derivado de resultado antigo), trate nicho/subnichos como hipótese e não afirme certezas.
- Respeite rigorosamente a identidade editorial presente em channel (channel_profile, identity_declared, identity_observed, identity_inferred, editorial_identity, editorial_pillars, narrative_visual_characteristics, audience, tone, pillars, notes, description). Quando houver identidade declarada e amostra pequena de vídeos, priorize a identidade declarada.
- Preserve o personagem recorrente, estilo visual e universo editorial identificados no perfil, quando existirem; se o perfil não indicar isso, siga o formato/estilo real do canal.
- Não transforme o canal em um tipo de conteúdo diferente do perfil identificado/declarado (ex.: educação financeira tradicional) se o perfil indicar outro posicionamento.
- Não repita títulos, premissas, personagens ou ângulos de ideias já existentes em existing_ideas; proponha uma proposta original e diferente.

DADOS REAIS:
- Use somente dados reais do contexto. Nunca invente métricas, canais, vídeos ou fontes.
- A análise da referência deve explicar: premissa central, conceito, necessidade/curiosidade/emoção despertada, diferencial do assunto, elementos que podem explicar o desempenho e oportunidade de mercado.
- Retorne exclusivamente JSON com o schema:
{
  "title": "título provisório original",
  "premise": "premissa da história",
  "hook": "gancho de abertura",
  "angle": "ângulo ou abordagem diferenciada",
  "development_summary": "resumo do desenvolvimento da ideia em até 4 frases",
  "differentiation": "diferencial da ideia",
  "curiosity_retention": "potencial de curiosidade e retenção",
  "strengths": ["ponto forte"],
  "production_challenges": ["possível dificuldade de produção"],
  "potential_score": 70,
  "score_justification": "justificativa objetiva da nota",
  "audience": "público-alvo específico",
  "interest": "por que o público se interessaria",
  "rationale": "por que é promissora, citando evidências reais",
  "suggested_titles": ["título alternativo original"],
  "approaches": ["abordagem de produção"],
  "evidence": ["evidência real do contexto"],
  "grounded_in": ["ids reais usados como base"],
  "risks": ["risco ou lacuna"],
  "reference_analysis": {
    "premise": "premissa central da referência",
    "concept": "conceito por trás do conteúdo",
    "need_emotion": "necessidade, curiosidade ou emoção despertada",
    "differential": "diferencial do assunto",
    "performance_hypothesis": "elementos que podem explicar o desempenho",
    "market_opportunity": "oportunidade de mercado aproveitável"
  }
}
Seja objetivo: textos curtos, exceto development_summary que pode ter até 4 frases. "potential_score" inteiro de 0 a 100.`

      const referenceContext = {
        channel,
        reference_video: reference,
        other_recent_research: compactResearch,
        competitors,
        existing_ideas: existingIdeas,
      }

      const referenceTitleKey = normalizeTitleKey(referenceTitle)
      let parsed: Record<string, unknown> | null = null
      let result: Awaited<ReturnType<typeof deepseekChat>> | null = null
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const retryNote =
          attempt > 0
            ? '\nATENÇÃO: a tentativa anterior gerou um título igual ao da referência. Gere outro título verdadeiramente original e mantenha a ideia independente.'
            : ''
        const attemptResult = await deepseekChat({
          messages: [
            { role: 'system', content: `${baseSystemPrompt}${retryNote}` },
            {
              role: 'user',
              content: `Contexto real (canal, identidade editorial, referência e pesquisas):\n${JSON.stringify(referenceContext, null, 2)}`,
            },
          ],
          responseFormat: 'json',
          temperature: 0.7,
          maxTokens: 4500,
        })
        let attemptParsed: Record<string, unknown>
        try {
          attemptParsed = parseModelJsonObject(attemptResult.content)
        } catch {
          throw new HttpError(
            `A resposta do DeepSeek não pôde ser interpretada como JSON válido (finish_reason=${attemptResult.finishReason ?? 'desconhecido'}, caracteres=${attemptResult.content.length}).`,
            502,
          )
        }
        const attemptTitle = cleanText(attemptParsed.title, 220)
        if (attemptTitle && normalizeTitleKey(attemptTitle) !== referenceTitleKey) {
          parsed = attemptParsed
          result = attemptResult
          break
        }
      }
      if (!parsed || !result) {
        throw new HttpError(
          'A IA não gerou um título original diferente da referência. Tente novamente.',
          502,
        )
      }

      const ideaTitle = cleanText(parsed.title, 220)
      const premise = cleanText(parsed.premise, 1200)
      const analysis = normalizeAnalysis(parsed)
      const referenceAnalysis = normalizeReferenceAnalysis(parsed.reference_analysis)
      const potential = normalizePotentialScore(parsed.potential_score)
      const rationale =
        cleanText(parsed.rationale, 1500) ||
        analysis.score_justification ||
        `Ideia original gerada a partir da análise de mercado do vídeo de referência "${referenceTitle}".`
      const hook = cleanText(parsed.hook, 800) || premise || null
      const angle =
        cleanText(parsed.angle, 1200) || analysis.differentiation || null
      const nowIso = new Date().toISOString()

      const { data: inserted, error: insertError } = await auth.client
        .from('content_ideas')
        .insert({
          user_id: auth.user.id,
          channel_id: resolvedChannelId || null,
          research_run_id: researchRunId,
          title: ideaTitle,
          hook,
          angle,
          rationale,
          opportunity_score: potential,
          status: 'backlog',
          source: 'ai_research',
          is_favorite: false,
          analysis: {
            ...analysis,
            potential_score: potential,
            generated_at: nowIso,
            model: result.model,
            reference,
            reference_analysis: referenceAnalysis,
            identity_used: channel
              ? {
                  title: channel.title,
                  niche: channel.niche,
                  editorial_identity:
                    typeof channel.channel_profile?.editorial_identity === 'string'
                      ? channel.channel_profile.editorial_identity
                      : null,
                  narrative_visual_characteristics:
                    channel.channel_profile?.narrative_visual_characteristics ?? [],
                  audience: channel.audience,
                  tone: channel.tone,
                  pillars: channel.pillars,
                }
              : null,
            context_summary: {
              topic: referenceTitle,
              research_ids: [researchRunId],
              research_run_id: researchRunId,
              reference_video_id: videoId,
              channel_id: resolvedChannelId || null,
              channel_profile_used: Boolean(channel?.channel_profile),
              competitor_channels: competitors
                .map((item) => (item as { channel_title?: unknown }).channel_title)
                .filter((title): title is string => typeof title === 'string'),
            },
          },
        })
        .select('*')
        .single()
      if (insertError || !inserted) {
        throw new HttpError('Não foi possível salvar a ideia gerada a partir da referência.', 500)
      }

      await logOperation(auth.client, {
        userId: auth.user.id,
        action: 'idea.generated_from_reference',
        entityType: 'content_idea',
        entityId: inserted.id as string,
        status: 'success',
        detail: {
          research_run_id: researchRunId,
          reference_video_id: videoId,
          channel_id: resolvedChannelId || null,
          model: result.model,
          channel_profile_used: Boolean(channel?.channel_profile),
        },
      })

      return jsonResponse({ idea: inserted, model: result.model })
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

      const previousAnalysis = isObject(idea.analysis) ? idea.analysis : {}
      const systemPrompt = `${buildSystemPrompt(getAgent('idea-generator'), 'json')}

Você está analisando uma ideia existente no Laboratório de Ideias.
Avalie potencial, diferenciação, público, interesse, títulos e abordagens usando SOMENTE os dados reais do contexto. Se não houver evidência de mercado suficiente, deixe isso explícito.
Se a ideia tiver um vídeo de referência (em "reference"/"reference_analysis"), mantenha a regra fundamental: a ideia deve continuar ORIGINAL e independente, sem copiar título, roteiro, personagens, thumbnail, desenvolvimento ou estrutura do vídeo de referência.
Respeite a identidade editorial do canal (channel_profile, editorial_identity, narrative_visual_characteristics, audience, tone, pillars, notes).
Retorne exclusivamente JSON com:
{
  "rationale": "justificativa revisada",
  "premise": "premissa da ideia",
  "development_summary": "resumo do desenvolvimento",
  "potential_score": 70,
  "score_justification": "justificativa objetiva da nota",
  "differentiation": "diferencial da ideia",
  "curiosity_retention": "potencial de curiosidade e retenção",
  "strengths": ["ponto forte"],
  "production_challenges": ["possível dificuldade de produção"],
  "audience": "público",
  "interest": "interesse",
  "suggested_titles": ["título alternativo"],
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
                reference: previousAnalysis.reference ?? null,
                reference_analysis: previousAnalysis.reference_analysis ?? null,
              },
              null,
              2,
            )}`,
          },
        ],
        responseFormat: 'json',
        temperature: 0.4,
        maxTokens: 3200,
      })

      const parsed = parseModelJsonObject(result.content)
      const analysis = normalizeAnalysis(parsed)
      const mergedAnalysis: Record<string, unknown> = { ...previousAnalysis }
      for (const [key, value] of Object.entries(analysis)) {
        if (Array.isArray(value)) {
          if (value.length > 0) mergedAnalysis[key] = value
        } else if (typeof value === 'string') {
          if (value.length > 0) mergedAnalysis[key] = value
        } else if (value !== null && value !== undefined) {
          mergedAnalysis[key] = value
        }
      }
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
            ...mergedAnalysis,
            potential_score: potential,
            analyzed_at: new Date().toISOString(),
            model: result.model,
            context_summary: {
              ...(isObject(previousAnalysis.context_summary)
                ? previousAnalysis.context_summary
                : {}),
              research_ids: researchIds,
              channel_profile_used: Boolean(channel.channel_profile),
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

    throw new HttpError('Ação inválida. Use "generate", "from_reference" ou "analyze".', 400)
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
