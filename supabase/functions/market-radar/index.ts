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
import {
  OUTLIER_CRITERIA,
  RADAR_KINDS,
  analyzeMarketWithDeepSeek,
  collectWebSources,
  collectYouTubeData,
  type RadarAnalysis,
  type RadarKind,
} from '../_shared/marketRadar.ts'
import { logOperation } from '../_shared/operationLog.ts'
import { loadChannelContext } from '../_shared/studioHelpers.ts'

function isRadarKind(value: string): value is RadarKind {
  return (RADAR_KINDS as readonly string[]).includes(value)
}

function fallbackProfileNiche(profile: Record<string, unknown> | null): string | null {
  return typeof profile?.main_niche === 'string' && profile.main_niche.trim()
    ? profile.main_niche.trim()
    : null
}

function sanitizeJsonSafe(value: unknown): unknown {
  if (typeof value === 'string') {
    let text = value
    const maybeWellFormed = text as unknown as { toWellFormed?: () => string }
    if (typeof maybeWellFormed.toWellFormed === 'function') {
      text = maybeWellFormed.toWellFormed()
    } else {
      text = text.replace(
        /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
        '\uFFFD',
      )
    }
    return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
  }
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (Array.isArray(value)) return value.map(sanitizeJsonSafe)
  if (value && typeof value === 'object') {
    const output: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      output[key] = sanitizeJsonSafe(item)
    }
    return output
  }
  return value
}

/**
 * Radar de Mercado — Fase 2.
 * Pipeline real: YouTube Data API v3 -> Firecrawl (rotação de 6 chaves) ->
 * interpretação DeepSeek -> persistência em research_runs.
 */
Deno.serve(async (req) => {
  const preflight = handleOptions(req)
  if (preflight) return preflight
  if (req.method !== 'POST') return methodNotAllowed()

  let userId: string | null = null
  let client: SupabaseClient | null = null
  let runId: string | null = null

  try {
    const auth = await requireUser(req)
    userId = auth.user.id
    client = auth.client

    const body = await readJsonBody(req)
    const queryInput = typeof body.query === 'string' ? body.query.trim() : ''
    const kind = typeof body.kind === 'string' ? body.kind.trim() : ''
    const channelId =
      typeof body.channel_id === 'string' && body.channel_id.trim()
        ? body.channel_id.trim()
        : null

    if (!isRadarKind(kind)) {
      throw new HttpError(
        'Tipo de pesquisa inválido. Use niche_scan, keyword_scan, outlier_scan ou opportunity_scan.',
        400,
      )
    }

    const channelContext = channelId ? await loadChannelContext(auth.client, channelId) : null
    const profile = channelContext?.channel_profile ?? null
    const profileNiche =
      (typeof profile?.main_niche === 'string' && profile.main_niche) ||
      channelContext?.niche ||
      channelContext?.title ||
      ''
    const query = queryInput || profileNiche
    if (query.length < 2) {
      throw new HttpError(
        'Informe um nicho, subnicho ou palavra-chave com pelo menos 2 caracteres ou selecione um canal com perfil identificado.',
        400,
      )
    }
    if (query.length > 120) {
      throw new HttpError('A consulta excede o limite de 120 caracteres.', 400)
    }
    const profileQueries: string[] = []
    const pushQuery = (value: unknown) => {
      if (typeof value === 'string' && value.trim().length >= 2 && value.trim().length <= 120) {
        profileQueries.push(value.trim())
      }
    }
    pushQuery(profileNiche)
    for (const item of Array.isArray(profile?.subniches) ? profile.subniches : []) pushQuery(item)
    for (const item of Array.isArray(profile?.recurring_themes) ? profile.recurring_themes : []) {
      pushQuery(item)
    }

    const { data: created, error: insertError } = await auth.client
      .from('research_runs')
      .insert({
        user_id: auth.user.id,
        channel_id: channelId,
        kind,
        query,
        parameters: {
          sources: ['youtube_data_api_v3', 'firecrawl', 'deepseek'],
          criteria: OUTLIER_CRITERIA,
          channel_id: channelId,
          auto_profile: Boolean(profile),
        },
        status: 'running',
        started_at: new Date().toISOString(),
      })
      .select('*')
      .single()
    if (insertError || !created) {
      throw new HttpError('Não foi possível registrar a pesquisa no histórico.', 500)
    }
    runId = created.id as string

    // 1. Coleta real na YouTube Data API v3
    const youtube = await collectYouTubeData(query, kind, {
      profileQueries: profileQueries.filter((item) => item.toLowerCase() !== query.toLowerCase()),
    })

    // 2. Coleta complementar no Firecrawl (não fatal se falhar)
    const web = await collectWebSources(query)
    const warnings = [...youtube.warnings]
    if (web.warning) warnings.push(web.warning)
    if (profile && profile.confidence === 'baixa') {
      warnings.push(
        'O perfil de mercado usado nesta pesquisa tem baixa confiança; trate nicho e subnichos como hipótese até atualizar o Mapa de Mercado com mais dados.',
      )
    }

    // 3. Interpretação pelo DeepSeek apenas sobre dados reais coletados
    const hasData = youtube.videos.length > 0 || web.sources.length > 0
    let analysis: RadarAnalysis
    let videos = youtube.videos
    let model: string | null = null
    let usage: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } | null =
      null

    if (hasData) {
      const ai = await analyzeMarketWithDeepSeek({
        query,
        kind,
        criteria: youtube.criteria,
        videos: youtube.videos,
        webSources: web.sources,
        warnings,
        channelProfile: profile,
        channelContext: channelContext
          ? {
              title: channelContext.title,
              niche: channelContext.niche,
              audience: channelContext.audience,
              tone: channelContext.tone,
              pillars: channelContext.pillars,
              notes: channelContext.notes,
            }
          : null,
      })
      analysis = ai.analysis
      model = ai.model
      usage = ai.usage
      const fallbackNiche =
        (typeof profile?.main_niche === 'string' && profile.main_niche) ||
        channelContext?.niche ||
        query
      videos = youtube.videos.map((video) => {
        const insight = ai.videoInsights.get(video.video_id)
        if (!insight) {
          return {
            ...video,
            niche: video.niche || fallbackNiche,
          }
        }
        return {
          ...video,
          niche: insight.niche || video.niche || fallbackNiche,
          subniche: insight.subniche || video.subniche,
          opportunity_indicator: insight.opportunity_indicator || video.opportunity_indicator,
          attention_reason: insight.attention_reason || video.attention_reason,
          strengths: insight.strengths.length > 0 ? insight.strengths : video.strengths,
        }
      })
    } else {
      analysis = {
        summary:
          'Nenhum vídeo ou fonte web foi encontrado para esta consulta nas integrações consultadas. Não há dados reais suficientes para identificar oportunidades.',
        themes: [],
        keywords: [],
        opportunities: [],
        risks: ['Consulta sem resultados nas fontes disponíveis.'],
        next_data_to_collect: [
          'Tentar uma consulta mais ampla ou um termo relacionado.',
          'Verificar cota e configuração das integrações YouTube Data API e Firecrawl.',
        ],
      }
    }

    const outliers = videos.filter((video) => video.outlier)
    const noResults = !hasData
    const resultPayload = {
      query,
      kind,
      criteria: youtube.criteria,
      search_orders: youtube.search_orders,
      queries_used: youtube.queries_used,
      channel_id: channelId,
      channel_profile_used: Boolean(profile),
      videos,
      outliers,
      web_sources: web.sources,
      analysis,
      warnings,
      no_results: noResults,
      sources_summary: {
        youtube_videos: videos.length,
        firecrawl_sources: web.sources.length,
        deepseek_used: hasData,
        deepseek_model: model,
        queries_attempted: youtube.queries_used.length,
        auto_profile: Boolean(profile),
        profile_niche: fallbackProfileNiche(profile),
      },
    }

    const safeResult = sanitizeJsonSafe(resultPayload) as Record<string, unknown>
    const safeSummary = sanitizeJsonSafe(analysis.summary.slice(0, 4000)) as string
    const serializedResult = JSON.stringify(safeResult)
    const updateBody = {
      status: 'completed',
      summary: safeSummary,
      result: safeResult,
      model,
      input_tokens: usage?.prompt_tokens ?? null,
      output_tokens: usage?.completion_tokens ?? null,
      completed_at: new Date().toISOString(),
      error_message: null,
    }
    const { data: updated, error: updateError } = await auth.client
      .from('research_runs')
      .update(updateBody)
      .eq('id', created.id)
      .select('*')
      .single()
    if (updateError || !updated) {
      console.error('market-radar: falha ao atualizar research_runs', {
        message: updateError?.message,
        code: updateError?.code,
        details: updateError?.details,
        hint: updateError?.hint,
        payloadBytes: serializedResult.length,
        bodyBytes: JSON.stringify(updateBody).length,
        videos: videos.length,
        webSources: web.sources.length,
      })
      throw new HttpError('Não foi possível salvar o resultado da pesquisa no histórico.', 500)
    }

    await logOperation(auth.client, {
      userId: auth.user.id,
      action: 'market_radar.completed',
      entityType: 'research_run',
      entityId: runId,
      status: 'success',
      detail: {
        kind,
        videos: videos.length,
        outliers: outliers.length,
        web_sources: web.sources.length,
        deepseek_used: hasData,
        auto_profile: Boolean(profile),
      },
    })

    return jsonResponse({ run: updated })
  } catch (error) {
    const message = error instanceof HttpError ? error.message : sanitizeErrorMessage(error)
    if (client && userId && runId) {
      await client
        .from('research_runs')
        .update({
          status: 'failed',
          error_message: message.slice(0, 1000),
          completed_at: new Date().toISOString(),
        })
        .eq('id', runId)
      await logOperation(client, {
        userId,
        action: 'market_radar.failed',
        entityType: 'research_run',
        entityId: runId,
        status: 'error',
        detail: { error: message.slice(0, 300) },
      })
    }
    if (error instanceof HttpError) {
      return errorResponse(error.message, error.status, error.details)
    }
    console.error('market-radar: erro inesperado', message)
    return errorResponse('Erro interno ao executar a pesquisa de mercado.', 500)
  }
})
