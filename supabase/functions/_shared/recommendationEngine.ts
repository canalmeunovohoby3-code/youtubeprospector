import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import { buildSystemPrompt, getAgent } from './agents.ts'
import {
  cleanText,
  stringList as centralStringList,
  uniqueStrings,
  type AnyRecord,
} from './channelIntelligence.ts'
import { deepseekChat } from './deepseek.ts'
import { sanitizeErrorMessage } from './http.ts'
import type { RadarAnalysis, RadarChannel, RadarVideo } from './marketRadar.ts'
import { isObject, parseModelJsonObject } from './studioHelpers.ts'

export type RecommendationPriority =
  | 'alta_prioridade'
  | 'boa_oportunidade'
  | 'oportunidade_experimental'

export type RecommendationScoreLevel = 'alta' | 'media' | 'baixa'

export type RecommendationOpportunityType =
  | 'tema_validado'
  | 'fora_da_curva'
  | 'tendencia_emergente'
  | 'lacuna_de_conteudo'
  | 'novo_angulo'
  | 'oportunidade_de_formato'
  | 'adaptacao'

export type RecommendationChannelReference = {
  channel_id: string
  title: string
  url: string
  thumbnail_url: string | null
  classification: string
  confidence: string
  relation_summary: string
  subscriber_count: number | null
  video_count: number | null
}

export type RecommendationVideoReference = {
  video_id: string
  title: string
  url: string
  thumbnail_url: string | null
  channel_id: string
  channel_title: string
  subscriber_count: number | null
  view_count: number | null
  published_at: string | null
  relevance: string
  performance_level: string
  outlier: boolean
  reference_type: string
  strengths: string[]
  attention_reason: string
}

export type RadarRecommendation = {
  id: string
  idea: string
  suggested_title: string
  why_it_can_work: string
  opportunity_type: RecommendationOpportunityType
  opportunity_signals: string[]
  channel_fit: string
  differential: string
  estimated_potential: {
    level: 'alto' | 'medio' | 'experimental'
    justification: string
    confidence: RecommendationScoreLevel
  }
  scores: {
    editorial_relevance: RecommendationScoreLevel
    audience_interest: RecommendationScoreLevel
    differentiation: RecommendationScoreLevel
    production_viability: RecommendationScoreLevel
    analysis_confidence: RecommendationScoreLevel
  }
  priority: RecommendationPriority
  references: {
    channels: RecommendationChannelReference[]
    videos: RecommendationVideoReference[]
  }
}

export type RecommendationStatus = 'ok' | 'insufficient_data' | 'failed' | 'not_generated'

export type RecommendationResult = {
  recommendations: RadarRecommendation[]
  status: RecommendationStatus
  note: string | null
  history_used: number
  model: string | null
  generated_at: string | null
}

const PRIORITIES: RecommendationPriority[] = [
  'alta_prioridade',
  'boa_oportunidade',
  'oportunidade_experimental',
]
const LEVELS: RecommendationScoreLevel[] = ['alta', 'media', 'baixa']
const OPPORTUNITY_TYPES: RecommendationOpportunityType[] = [
  'tema_validado',
  'fora_da_curva',
  'tendencia_emergente',
  'lacuna_de_conteudo',
  'novo_angulo',
  'oportunidade_de_formato',
  'adaptacao',
]
const POTENTIAL_LEVELS: Array<'alto' | 'medio' | 'experimental'> = [
  'alto',
  'medio',
  'experimental',
]

function normalizeKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function normalizeLevel(value: unknown, fallback: RecommendationScoreLevel = 'baixa'): RecommendationScoreLevel {
  return typeof value === 'string' && (LEVELS as string[]).includes(value)
    ? (value as RecommendationScoreLevel)
    : fallback
}

function normalizePriority(
  value: unknown,
  scores: RadarRecommendation['scores'],
  confidence: RecommendationScoreLevel,
): RecommendationPriority {
  if (typeof value === 'string' && (PRIORITIES as string[]).includes(value)) {
    return value as RecommendationPriority
  }
  if (scores.editorial_relevance === 'alta' && scores.audience_interest === 'alta' && confidence !== 'baixa') {
    return 'alta_prioridade'
  }
  if (scores.editorial_relevance === 'alta' || scores.audience_interest === 'alta') {
    return 'boa_oportunidade'
  }
  return 'oportunidade_experimental'
}

function normalizeOpportunityType(value: unknown): RecommendationOpportunityType {
  return typeof value === 'string' && (OPPORTUNITY_TYPES as string[]).includes(value)
    ? (value as RecommendationOpportunityType)
    : 'novo_angulo'
}

function newRecommendationId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID()
    }
  } catch {
    /* ignore */
  }
  return `rec-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

export async function loadRecommendationHistory(
  client: SupabaseClient,
  channelId: string | null,
): Promise<{
  existing_ideas: Array<{ id: string; title: string; hook: string | null; angle: string | null; status: string }>
  previous_recommendations: Array<{ idea: string; suggested_title: string; priority: string | null }>
  history_keys: Set<string>
}> {
  const existing_ideas: Array<{ id: string; title: string; hook: string | null; angle: string | null; status: string }> = []
  const previous_recommendations: Array<{ idea: string; suggested_title: string; priority: string | null }> = []
  const history_keys = new Set<string>()

  try {
    let ideasQuery = client
      .from('content_ideas')
      .select('id,title,hook,angle,status,channel_id,created_at')
      .order('created_at', { ascending: false })
      .limit(25)
    if (channelId) ideasQuery = ideasQuery.eq('channel_id', channelId)
    const { data: ideas } = await ideasQuery
    for (const row of ideas ?? []) {
      if (!isObject(row)) continue
      const title = cleanText(row.title, 220)
      if (!title) continue
      existing_ideas.push({
        id: String(row.id ?? ''),
        title,
        hook: cleanText(row.hook, 400) || null,
        angle: cleanText(row.angle, 400) || null,
        status: cleanText(row.status, 40) || 'backlog',
      })
      history_keys.add(normalizeKey(title))
    }
  } catch {
    /* histórico é opcional; não bloqueia a geração */
  }

  try {
    let runsQuery = client
      .from('research_runs')
      .select('id,result,created_at,channel_id')
      .in('kind', ['niche_scan', 'keyword_scan', 'outlier_scan', 'opportunity_scan'])
      .eq('status', 'completed')
      .order('created_at', { ascending: false })
      .limit(8)
    if (channelId) runsQuery = runsQuery.eq('channel_id', channelId)
    const { data: runs } = await runsQuery
    for (const run of runs ?? []) {
      if (!isObject(run) || !isObject(run.result)) continue
      const recs = Array.isArray(run.result.recommendations) ? run.result.recommendations : []
      for (const rec of recs) {
        if (!isObject(rec)) continue
        const suggestedTitle = cleanText(rec.suggested_title, 220)
        const idea = cleanText(rec.idea, 500)
        if (!suggestedTitle && !idea) continue
        previous_recommendations.push({
          idea,
          suggested_title: suggestedTitle,
          priority: cleanText(rec.priority, 40) || null,
        })
        if (suggestedTitle) history_keys.add(normalizeKey(suggestedTitle))
        if (idea) history_keys.add(normalizeKey(idea.slice(0, 110)))
        if (previous_recommendations.length >= 25) break
      }
      if (previous_recommendations.length >= 25) break
    }
  } catch {
    /* histórico é opcional */
  }

  return { existing_ideas, previous_recommendations, history_keys }
}

function emptyResult(
  status: RecommendationStatus,
  note: string,
  historyUsed = 0,
  model: string | null = null,
): RecommendationResult {
  return {
    recommendations: [],
    status,
    note,
    history_used: historyUsed,
    model,
    generated_at: null,
  }
}

export async function generateOpportunityRecommendations(input: {
  client: SupabaseClient
  channelId: string | null
  profile: AnyRecord | null
  channelContext: AnyRecord | null
  channels: RadarChannel[]
  videos: RadarVideo[]
  analysis: RadarAnalysis
}): Promise<RecommendationResult> {
  if (!input.profile) {
    return emptyResult(
      'insufficient_data',
      'Não há perfil editorial do canal para avaliar adequação das ideias. Gere o Mapa de Mercado do canal e execute o Radar novamente.',
    )
  }
  if (input.channels.length === 0 || input.videos.length === 0) {
    return emptyResult(
      'insufficient_data',
      'Não há evidências reais suficientes (canais e vídeos relevantes) nesta pesquisa para recomendar ideias com segurança.',
    )
  }

  const history = await loadRecommendationHistory(input.client, input.channelId)
  const historyUsed = history.existing_ideas.length + history.previous_recommendations.length

  const systemPrompt = `${buildSystemPrompt(getAgent('market-researcher'), 'json')}

Você é um estrategista sênior de conteúdo do YouTube no YouTube Prospector.
Sua tarefa é responder: "Considerando o perfil deste canal, o comportamento do mercado e os resultados desta pesquisa, qual vídeo seria uma boa aposta para produzir agora?"
Você recebeu o perfil editorial central, canais aprovados, vídeos reais coletados com métricas, análise da pesquisa e histórico de ideias/recomendações.

REGRAS OBRIGATÓRIAS:
- Use SOMENTE os dados reais fornecidos. Nunca invente vídeos, canais, métricas, datas, visualizações ou evidências.
- Gere de 3 a 5 recomendações SOMENTE quando houver evidências suficientes. Se os dados forem insuficientes, gere menos (ou nenhuma) e explique em "insufficient_reason". É melhor recomendar pouco com qualidade do que preencher número.
- Cada recomendação deve ser uma IDEIA CONCRETA E ESPECÍFICA de vídeo: assunto definido, ângulo, promessa para o espectador e motivo estratégico. NUNCA faça sugestões genéricas como "faça vídeos sobre curiosidades", "fale sobre dinheiro", "produza conteúdo de tecnologia" ou "faça um vídeo sobre viagens".
- Não confunda visualizações altas com oportunidade. Um vídeo com muitas views sem relação editorial com o canal NÃO deve ser recomendado. A relevância editorial tem prioridade.
- Você pode propor oportunidade emergente com poucos vídeos, desde que explique a incerteza e reduza a confiança.
- A identidade declarada do canal tem prioridade quando houver informações suficientes, sem ignorar evidências contraditórias. Respeite público, linguagem, formato, pilares e estilo.
- Diferencie claramente os tipos de oportunidade: "tema_validado", "fora_da_curva", "tendencia_emergente", "lacuna_de_conteudo", "novo_angulo", "oportunidade_de_formato", "adaptacao".
- A abordagem deve ser ORIGINAL: não copie título, roteiro, personagens, thumbnail ou estrutura particular dos vídeos de referência. Transforme o aprendizado de mercado em uma proposta independente. NÃO recomende ideias que sejam apenas reformulações de títulos de concorrentes.
- Priorize ideias que combinem evidências reais do mercado + adequação ao canal + potencial de interesse do público + diferenciação editorial + viabilidade de produção.
- Evite repetir títulos, premissas ou ângulos presentes em existing_ideas e previous_recommendations. Proponha algo novo.
- Em cada recomendação, cite referências REAIS usando exclusivamente IDs de canais em approved_channels e IDs de vídeos em videos (campos reference_channel_ids e reference_video_ids). Toda recomendação deve ter ao menos uma referência real.
- Avalie separadamente (alta|media|baixa): editorial_relevance, audience_interest, differentiation, production_viability, analysis_confidence.
- Classifique priority como "alta_prioridade", "boa_oportunidade" ou "oportunidade_experimental". Não prometa visualizações ou viralização; "estimated_potential" é qualitativo (level: "alto"|"medio"|"experimental") com justificativa e confiança.
- Se houver poucos dados, deixe explícito nas justificativas e na confiança; nunca invente certeza.
- Seja objetivo e conciso em cada campo (1 a 3 frases), exceto "idea" que pode ter até 4 frases.

Retorne exclusivamente JSON:
{
  "recommendations": [
    {
      "idea": "ideia concreta do vídeo: assunto + abordagem + promessa",
      "suggested_title": "título estratégico e atrativo",
      "why_it_can_work": "por que pode funcionar, baseado em dados reais da pesquisa",
      "opportunity_type": "tema_validado|fora_da_curva|tendencia_emergente|lacuna_de_conteudo|novo_angulo|oportunidade_de_formato|adaptacao",
      "opportunity_signals": ["sinal real de oportunidade"],
      "channel_fit": "por que combina com perfil editorial, público e estilo do canal",
      "differential": "como abordar de forma original sem copiar concorrentes",
      "estimated_potential": { "level": "alto|medio|experimental", "justification": "justificativa qualitativa", "confidence": "alta|media|baixa" },
      "scores": {
        "editorial_relevance": "alta|media|baixa",
        "audience_interest": "alta|media|baixa",
        "differentiation": "alta|media|baixa",
        "production_viability": "alta|media|baixa",
        "analysis_confidence": "alta|media|baixa"
      },
      "priority": "alta_prioridade|boa_oportunidade|oportunidade_experimental",
      "reference_channel_ids": ["ids reais de approved_channels"],
      "reference_video_ids": ["ids reais de videos"]
    }
  ],
  "insufficient_reason": null
}`

  const buildContext = (compact: boolean) => ({
    target_channel: input.channelContext
      ? {
          title: input.channelContext.title,
          niche: input.channelContext.niche,
          description: input.channelContext.description,
          audience: input.channelContext.audience,
          tone: input.channelContext.tone,
          pillars: input.channelContext.pillars,
          notes: input.channelContext.notes,
        }
      : null,
    profile: {
      main_niche: input.profile?.main_niche ?? null,
      niche: input.profile?.niche ?? null,
      subniches: input.profile?.subniches ?? [],
      editorial_identity: input.profile?.editorial_identity ?? null,
      editorial_pillars: input.profile?.editorial_pillars ?? [],
      content_formats: input.profile?.content_formats ?? [],
      narrative_types: input.profile?.narrative_types ?? [],
      visual_style: input.profile?.visual_style ?? [],
      audience: input.profile?.audience ?? [],
      recurring_themes: input.profile?.recurring_themes ?? [],
      potential_topics: input.profile?.potential_topics ?? [],
      language: input.profile?.language ?? null,
      market_region: input.profile?.market_region ?? null,
      identity_declared: input.profile?.identity_declared ?? null,
      identity_observed: compact ? undefined : input.profile?.identity_observed ?? null,
      identity_inferred: input.profile?.identity_inferred ?? null,
      confidence: input.profile?.confidence ?? null,
      limitations: input.profile?.limitations ?? [],
    },
    approved_channels: input.channels.map((channel) => ({
      channel_id: channel.channel_id,
      title: channel.title,
      handle: channel.handle,
      classification: channel.classification,
      confidence: channel.confidence,
      relation_summary: channel.relation_summary,
      detected_niche: channel.detected_niche,
      detected_formats: channel.detected_formats,
      subscribers: channel.subscriber_count,
      video_count: channel.video_count,
      average_views: channel.average_views,
      channel_stage: channel.channel_stage,
      growth_status: channel.growth_status,
    })),
    videos: (compact ? input.videos.slice(0, 16) : input.videos).map((video) => ({
      video_id: video.video_id,
      title: video.title,
      channel_id: video.channel_id,
      channel_title: video.channel_title,
      reference_type: video.reference_type,
      relevance: video.relevance,
      relevance_reason: video.relevance_reason,
      editorial_fit: video.editorial_fit,
      performance_level: video.performance_level,
      opportunity_indicator: video.opportunity_indicator,
      views: video.view_count,
      subscribers: video.subscriber_count,
      views_per_subscriber: video.views_per_subscriber,
      performance_vs_channel_median: video.performance_vs_channel_sample,
      views_per_day: video.views_per_day,
      outlier: video.outlier,
      outlier_reasons: video.outlier_reasons,
      niche: video.niche,
      subniche: video.subniche,
      strengths: video.strengths,
      attention_reason: video.attention_reason,
      published_at: video.published_at,
      duration_seconds: video.duration_seconds,
      description: video.description?.slice(0, compact ? 180 : 320) ?? null,
    })),
    research_analysis: {
      summary: input.analysis.summary,
      themes: input.analysis.themes,
      keywords: input.analysis.keywords,
      opportunities: input.analysis.opportunities,
      risks: input.analysis.risks,
      next_data_to_collect: input.analysis.next_data_to_collect,
    },
    existing_ideas: compact ? history.existing_ideas.slice(0, 8) : history.existing_ideas,
    previous_recommendations: compact
      ? history.previous_recommendations.slice(0, 8)
      : history.previous_recommendations,
  })

  let parsed: Record<string, unknown> | null = null
  let result: Awaited<ReturnType<typeof deepseekChat>> | null = null
  let lastError = ''
  for (const compact of [false, true]) {
    try {
      const attempt = await deepseekChat({
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: `Contexto real da pesquisa concluída:\n${JSON.stringify(buildContext(compact), null, 2)}`,
          },
        ],
        responseFormat: 'json',
        temperature: compact ? 0.25 : 0.35,
        maxTokens: 8192,
      })
      parsed = parseModelJsonObject(attempt.content)
      result = attempt
      break
    } catch (error) {
      lastError = sanitizeErrorMessage(error)
      if (!lastError.toLowerCase().includes('json')) break
    }
  }
  if (!parsed || !result) {
    return emptyResult(
      'failed',
      `Não foi possível gerar recomendações agora (${lastError.slice(0, 140)}). Os resultados da pesquisa foram preservados.`,
      historyUsed,
    )
  }

  const channelById = new Map(input.channels.map((channel) => [channel.channel_id, channel]))
  const videoById = new Map(input.videos.map((video) => [video.video_id, video]))
  const seenKeys = new Set(history.history_keys)
  const recommendations: RadarRecommendation[] = []
  let droppedInvalid = 0
  let droppedDuplicates = 0
  const rawList = Array.isArray(parsed.recommendations) ? parsed.recommendations : []

  for (const raw of rawList) {
    if (recommendations.length >= 5) break
    if (!isObject(raw)) continue
    const idea = cleanText(raw.idea, 1400)
    const suggestedTitle = cleanText(raw.suggested_title, 220)
    const why = cleanText(raw.why_it_can_work, 1200)
    if (!idea || !suggestedTitle || !why) {
      droppedInvalid += 1
      continue
    }
    const channelIds = centralStringList(raw.reference_channel_ids, 6, 80).filter((id) =>
      channelById.has(id),
    )
    const videoIds = centralStringList(raw.reference_video_ids, 8, 80).filter((id) =>
      videoById.has(id),
    )
    if (channelIds.length === 0 && videoIds.length === 0) {
      droppedInvalid += 1
      continue
    }
    const titleKey = normalizeKey(suggestedTitle)
    const ideaKey = normalizeKey(idea.slice(0, 110))
    if (seenKeys.has(titleKey) || (ideaKey.length > 0 && seenKeys.has(ideaKey))) {
      droppedDuplicates += 1
      continue
    }
    seenKeys.add(titleKey)
    if (ideaKey) seenKeys.add(ideaKey)

    const rawScores = isObject(raw.scores) ? raw.scores : {}
    const scores: RadarRecommendation['scores'] = {
      editorial_relevance: normalizeLevel(rawScores.editorial_relevance),
      audience_interest: normalizeLevel(rawScores.audience_interest),
      differentiation: normalizeLevel(rawScores.differentiation),
      production_viability: normalizeLevel(rawScores.production_viability),
      analysis_confidence: normalizeLevel(rawScores.analysis_confidence),
    }
    const rawPotential = isObject(raw.estimated_potential) ? raw.estimated_potential : {}
    const potentialLevel =
      typeof rawPotential.level === 'string' && (POTENTIAL_LEVELS as string[]).includes(rawPotential.level)
        ? (rawPotential.level as RadarRecommendation['estimated_potential']['level'])
        : rawScores.editorial_relevance === 'alta' && rawScores.analysis_confidence === 'alta'
          ? 'alto'
          : rawScores.editorial_relevance === 'media' || rawScores.audience_interest === 'media'
            ? 'medio'
            : 'experimental'
    const potentialConfidence = normalizeLevel(rawPotential.confidence)
    const references = {
      channels: channelIds.map((id) => {
        const channel = channelById.get(id) as RadarChannel
        return {
          channel_id: channel.channel_id,
          title: channel.title,
          url: channel.url,
          thumbnail_url: channel.thumbnail_url,
          classification: channel.classification,
          confidence: channel.confidence,
          relation_summary: channel.relation_summary,
          subscriber_count: channel.subscriber_count,
          video_count: channel.video_count,
        }
      }),
      videos: videoIds.map((id) => {
        const video = videoById.get(id) as RadarVideo
        return {
          video_id: video.video_id,
          title: video.title,
          url: video.url,
          thumbnail_url: video.thumbnail_url,
          channel_id: video.channel_id,
          channel_title: video.channel_title,
          subscriber_count: video.subscriber_count,
          view_count: video.view_count,
          published_at: video.published_at,
          relevance: video.relevance ?? 'media',
          performance_level: video.performance_level ?? 'dados_insuficientes',
          outlier: video.outlier,
          reference_type: video.reference_type ?? '',
          strengths: video.strengths ?? [],
          attention_reason: video.attention_reason ?? '',
        }
      }),
    }
    const opportunitySignals = uniqueStrings([
      ...(Array.isArray(raw.opportunity_signals) ? raw.opportunity_signals : []),
    ], 6, 220)
    recommendations.push({
      id: newRecommendationId(),
      idea,
      suggested_title: suggestedTitle,
      why_it_can_work: why,
      opportunity_type: normalizeOpportunityType(raw.opportunity_type),
      opportunity_signals:
        opportunitySignals.length > 0
          ? opportunitySignals
          : ['Sinal derivado do cruzamento entre perfil editorial e vídeos relevantes desta pesquisa.'],
      channel_fit: cleanText(raw.channel_fit, 1000),
      differential: cleanText(raw.differential, 1000),
      estimated_potential: {
        level: potentialLevel,
        justification:
          cleanText(rawPotential.justification, 1000) ||
          'Avaliação qualitativa baseada nas evidências reais desta pesquisa.',
        confidence: potentialConfidence,
      },
      scores,
      priority: normalizePriority(raw.priority, scores, potentialConfidence),
      references,
    })
  }

  if (recommendations.length === 0) {
    const parsedReason = cleanText(parsed.insufficient_reason, 600)
    const note =
      parsedReason ||
      (droppedDuplicates > 0
        ? 'As recomendações geradas repetiam ideias ou recomendações já existentes; não há novas oportunidades suficientes nesta pesquisa.'
        : droppedInvalid > 0
          ? 'A IA não produziu recomendações com referências reais válidas suficientes para esta pesquisa.'
          : 'Não há evidências suficientes nesta pesquisa para recomendar ideias com segurança.')
    return {
      recommendations: [],
      status: 'insufficient_data',
      note,
      history_used: historyUsed,
      model: result.model,
      generated_at: new Date().toISOString(),
    }
  }

  const parsedReason = cleanText(parsed.insufficient_reason, 600)
  const notes: string[] = []
  if (parsedReason) notes.push(parsedReason)
  if (recommendations.length < 3) {
    notes.push(
      `Foram geradas ${recommendations.length} recomendação(ões) após validação de evidências e deduplicação; a pesquisa tem dados limitados para mais oportunidades seguras.`,
    )
  }
  if (droppedDuplicates > 0) {
    notes.push(`${droppedDuplicates} recomendação(ões) repetida(s) foram descartadas para evitar duplicidade.`)
  }
  if (droppedInvalid > 0) {
    notes.push(`${droppedInvalid} recomendação(ões) sem referências reais válidas foram descartadas.`)
  }

  return {
    recommendations,
    status: 'ok',
    note: notes.length > 0 ? notes.join(' ') : null,
    history_used: historyUsed,
    model: result.model,
    generated_at: new Date().toISOString(),
  }
}
