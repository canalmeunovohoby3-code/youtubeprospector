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
  RADAR_VIDEO_FORMATS,
  buildRadarQueryPlan,
  type RadarVideoFormat,
} from '../_shared/channelIntelligence.ts'
import {
  OUTLIER_CRITERIA,
  RADAR_KINDS,
  collectWebSources,
  type RadarKind,
} from '../_shared/marketRadar.ts'
import { logOperation } from '../_shared/operationLog.ts'
import { runRadarEngine } from '../_shared/radarEngine.ts'
import { seedVideoMonitoring } from '../_shared/radarMonitoring.ts'
import {
  loadChannelContext,
  loadOwnedChannelIdentifiers,
} from '../_shared/studioHelpers.ts'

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
    const videoFormat: RadarVideoFormat =
      typeof body.video_format === 'string' &&
      (RADAR_VIDEO_FORMATS as readonly string[]).includes(body.video_format)
        ? (body.video_format as RadarVideoFormat)
        : 'long'
    const periodDaysRaw =
      typeof body.period_days === 'number'
        ? body.period_days
        : typeof body.period_days === 'string' && body.period_days.trim()
          ? Number(body.period_days)
          : null
    const periodDays =
      periodDaysRaw !== null && Number.isFinite(periodDaysRaw) && periodDaysRaw > 0
        ? Math.round(periodDaysRaw)
        : null
    const channelSize =
      typeof body.channel_size === 'string' && body.channel_size.trim()
        ? body.channel_size.trim()
        : null
    const parseOptionalViews = (raw: unknown, label: string): number | null => {
      if (raw === null || raw === undefined || raw === '') return null
      const value = typeof raw === 'number' ? raw : Number(String(raw).trim())
      if (!Number.isFinite(value) || value < 0) {
        throw new HttpError(`${label} inválidas. Informe um número maior ou igual a zero.`, 400)
      }
      return Math.round(value)
    }
    const minViews = parseOptionalViews(body.min_views, 'Visualizações mínimas')
    const maxViews = parseOptionalViews(body.max_views, 'Visualizações máximas')
    const minVsr = parseOptionalViews(body.min_vsr, 'VSR mínimo')
    const minOutlierMultiplier = parseOptionalViews(body.min_outlier_multiplier, 'Multiplicador de outlier mínimo')
    const minSubscribers = parseOptionalViews(body.min_subscribers, 'Inscritos mínimos')
    const maxSubscribers = parseOptionalViews(body.max_subscribers, 'Inscritos máximos')
    const requireConfidentBaseline = body.require_confident_baseline === true
    const effectiveMinViews = Math.max(OUTLIER_CRITERIA.min_views, minViews ?? OUTLIER_CRITERIA.min_views)
    if (maxViews !== null && maxViews < effectiveMinViews) {
      throw new HttpError(
        `As visualizações máximas (${maxViews.toLocaleString('pt-BR')}) devem ser maiores ou iguais ao mínimo aplicado (${effectiveMinViews.toLocaleString('pt-BR')}).`,
        400,
      )
    }
    if (minSubscribers !== null && maxSubscribers !== null && maxSubscribers < minSubscribers) {
      throw new HttpError('Os inscritos máximos devem ser maiores ou iguais aos inscritos mínimos.', 400)
    }

    if (!isRadarKind(kind)) {
      throw new HttpError(
        'Tipo de pesquisa inválido. Use niche_scan, keyword_scan, outlier_scan ou opportunity_scan.',
        400,
      )
    }

    if (!queryInput && !channelId) {
      throw new HttpError(
        'Selecione um canal com perfil editorial ou informe um tema/consulta para pesquisar.',
        400,
      )
    }
    let effectiveChannelId = channelId
    if (!effectiveChannelId) {
      // Se o usuário não escolheu canal, usa automaticamente o canal próprio conectado como perfil editorial.
      const { data: owned } = await auth.client
        .from('channels')
        .select('id')
        .eq('is_owned', true)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle()
      if (owned?.id) effectiveChannelId = owned.id as string
    }
    const channelContext = effectiveChannelId
      ? await loadChannelContext(auth.client, effectiveChannelId)
      : null
    const profile = channelContext?.channel_profile ?? null
    const queryPlan = buildRadarQueryPlan(profile, queryInput)
    if (queryPlan.all_queries.length === 0) {
      throw new HttpError(
        'Não há consultas suficientes. Gere o Mapa de Mercado do canal ou informe uma consulta.',
        400,
      )
    }
    const query = queryPlan.primary_query
    const queryAdjustmentWarnings = queryPlan.adjustments.map(
      (item) =>
        `Consulta longa (${item.original_length} caracteres) ajustada automaticamente para consultas curtas: "${item.original_excerpt.slice(0, 70)}…" → ${item.generated.map((value) => `"${value}"`).join(', ')}`,
    )

    const ownedChannels = await loadOwnedChannelIdentifiers(auth.client, auth.user.id)
    const ownYoutubeChannelIds = new Set<string>()
    for (const owned of ownedChannels) {
      if (owned.youtube_channel_id) ownYoutubeChannelIds.add(owned.youtube_channel_id)
    }
    if (
      channelContext?.is_owned === true &&
      typeof channelContext.youtube_channel_id === 'string' &&
      channelContext.youtube_channel_id
    ) {
      ownYoutubeChannelIds.add(channelContext.youtube_channel_id)
    }

    // Proteção contra execuções duplicadas simultâneas para o mesmo canal/tipo.
    const runningCutoff = new Date(Date.now() - 2 * 60 * 1000).toISOString()
    let runningQuery = auth.client
      .from('research_runs')
      .select('id')
      .eq('status', 'running')
      .eq('kind', kind)
      .gte('started_at', runningCutoff)
      .limit(1)
    runningQuery = effectiveChannelId
      ? runningQuery.eq('channel_id', effectiveChannelId)
      : runningQuery.is('channel_id', null)
    const { data: runningDuplicates } = await runningQuery
    if (Array.isArray(runningDuplicates) && runningDuplicates.length > 0) {
      throw new HttpError(
        'Já existe uma pesquisa em andamento para este canal/tipo. Aguarde a conclusão antes de iniciar outra.',
        409,
      )
    }

    const { data: created, error: insertError } = await auth.client
      .from('research_runs')
      .insert({
        user_id: auth.user.id,
        channel_id: effectiveChannelId,
        kind,
        query,
        parameters: {
          sources: ['youtube_data_api_v3', 'firecrawl', 'deepseek'],
          criteria: OUTLIER_CRITERIA,
          channel_id: effectiveChannelId,
          auto_profile: Boolean(profile),
          video_format: videoFormat,
          period_days: periodDays,
          channel_size: channelSize,
          min_views: effectiveMinViews,
          max_views: maxViews,
          min_vsr: minVsr,
          min_outlier_multiplier: minOutlierMultiplier,
          require_confident_baseline: requireConfidentBaseline,
          min_subscribers: minSubscribers,
          max_subscribers: maxSubscribers,
          queries_planned: queryPlan.all_queries,
          query_adjustments: queryPlan.adjustments.map((item) => ({
            original_length: item.original_length,
            generated: item.generated,
          })),
          profile_generated_at: channelContext?.profile_generated_at ?? null,
        },
        status: 'running',
        started_at: new Date().toISOString(),
      })
      .select('*')
      .single()
    if (insertError || !created) {
      if (
        insertError?.code === '23505' ||
        String(insertError?.message ?? '').toLowerCase().includes('duplicate')
      ) {
        throw new HttpError(
          'Já existe uma pesquisa em andamento para este canal/tipo. Aguarde a conclusão antes de iniciar outra.',
          409,
        )
      }
      throw new HttpError('Não foi possível registrar a pesquisa no histórico.', 500)
    }
    runId = created.id as string

    // 1. Nova descoberta inteligente: canais primeiro, relevância editorial separada do desempenho.
    const webQuery = queryPlan.primary_query
    const [youtube, web] = await Promise.all([
      runRadarEngine({
        client: auth.client,
        channelId: effectiveChannelId,
        channelContext: channelContext
          ? {
              title: channelContext.title,
              niche: channelContext.niche,
              description: channelContext.description,
              audience: channelContext.audience,
              tone: channelContext.tone,
              pillars: channelContext.pillars,
              notes: channelContext.notes,
              is_owned: channelContext.is_owned,
              youtube_channel_id: channelContext.youtube_channel_id,
            }
          : null,
        profile,
        overrideQuery: queryInput,
        kind,
        ownYoutubeChannelIds: Array.from(ownYoutubeChannelIds),
        videoFormat,
        periodDays,
        channelSize,
        minViews: effectiveMinViews,
        maxViews,
        minVsr,
        minOutlierMultiplier,
        requireConfidentBaseline,
        minSubscribers,
        maxSubscribers,
      }),
      collectWebSources(webQuery),
    ])
    const videos = youtube.videos
    const channels = youtube.channels
    const analysis = youtube.analysis
    const model = youtube.model
    const usage = youtube.usage
    const hasRelevantData = videos.length > 0 || channels.length > 0
    const noResults = videos.length === 0
    const outliers = youtube.outliers
    const directCompetitors = channels.filter((channel) => channel.classification === 'direct_competitor')
    const formatReferences = channels.filter((channel) => channel.classification === 'format_reference')
    const adjacentChannels = channels.filter((channel) => channel.classification === 'adjacent')
    // Registra snapshot inicial e watchlist dos vídeos finais para histórico de crescimento.
    const monitorSeed = await seedVideoMonitoring(
      auth.client,
      auth.user.id,
      runId,
      videos.map((video) => ({
        video_id: video.video_id,
        channel_id: video.channel_id,
        channel_title: video.channel_title,
        title: video.title,
        thumbnail_url: video.thumbnail_url,
        published_at: video.published_at,
        duration_seconds: video.duration_seconds,
        view_count: video.view_count,
        like_count: video.like_count,
        comment_count: video.comment_count,
        subscriber_count: video.subscriber_count,
      })),
    )
    const warnings = [...queryAdjustmentWarnings, ...youtube.warnings]
    if (web.warning) warnings.push(web.warning)
    if (monitorSeed.warning) warnings.push(monitorSeed.warning)
    const recommendations = youtube.recommendations
    const recommendationStatus = youtube.recommendation_status
    const resultPayload = {
      query,
      kind,
      criteria: youtube.criteria,
      search_orders: youtube.search_orders,
      queries_used: youtube.queries_used,
      query_adjustments: queryPlan.adjustments.map((item) => ({
        original_length: item.original_length,
        generated: item.generated,
      })),
      channel_id: effectiveChannelId,
      channel_profile_used: Boolean(profile),
      channels,
      videos,
      outliers,
      web_sources: web.sources,
      analysis,
      warnings,
      no_results: noResults,
      exclusions: youtube.exclusions,
      cache: youtube.cache,
      profile_generated_at: youtube.profile_generated_at,
      filters_applied: youtube.filters_applied,
      recommendations,
      recommendation_status: recommendationStatus,
      recommendation_note: youtube.recommendation_note,
      recommendation_generated_at: youtube.recommendation_generated_at,
      recommendation_history_used: youtube.recommendation_history_used,
      recommendation_model: youtube.recommendation_model,
      funnel: youtube.funnel,
      trends: youtube.trends,
      sources_summary: {
        youtube_videos: videos.length,
        youtube_channels: channels.length,
        direct_competitors: directCompetitors.length,
        format_references: formatReferences.length,
        adjacent_channels: adjacentChannels.length,
        firecrawl_sources: web.sources.length,
        deepseek_used: hasRelevantData,
        deepseek_model: model,
        queries_attempted: youtube.queries_used.length,
        auto_profile: Boolean(profile),
        profile_source: channelContext?.profile_source ?? null,
        profile_niche: fallbackProfileNiche(profile),
        profile_confidence: typeof profile?.confidence === 'string' ? profile.confidence : null,
        video_format: videoFormat,
        period_days: periodDays,
        channel_size: channelSize,
        min_views: effectiveMinViews,
        max_views: maxViews,
        min_vsr: minVsr,
        min_outlier_multiplier: minOutlierMultiplier,
        require_confident_baseline: requireConfidentBaseline,
        min_subscribers: minSubscribers,
        max_subscribers: maxSubscribers,
        trends_count: youtube.trends.trends.length,
        video_monitors_seeded: monitorSeed.monitors,
        initial_snapshots_saved: monitorSeed.snapshots,
        cache_used: youtube.cache.used,
        recommendations_count: recommendations.length,
        recommendation_status: recommendationStatus,
        recommendation_model: youtube.recommendation_model,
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
        channels: channels.length,
        direct_competitors: directCompetitors.length,
        format_references: formatReferences.length,
        outliers: outliers.length,
        web_sources: web.sources.length,
        deepseek_used: hasRelevantData,
        auto_profile: Boolean(profile),
        cache_used: youtube.cache.used,
        exclusions: youtube.exclusions,
        recommendations: recommendations.length,
        recommendation_status: recommendationStatus,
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
