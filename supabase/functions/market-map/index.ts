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
  buildObservedIdentity,
  normalizeEditorialProfile,
  resolveChannelReference,
  uniqueStrings as centralUniqueStrings,
} from '../_shared/channelIntelligence.ts'
import {
  MAP_CRITERIA,
  classifyChannelSegment,
  discoverCandidates,
  fetchSelectedChannel,
  resolveYoutubeChannelId,
  sanitizeJsonSafe,
  selectAndAnalyzeMarket,
  type MarketMapAnalysis,
} from '../_shared/marketMap.ts'
import { logOperation } from '../_shared/operationLog.ts'

function mapSnapshotVideo(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const video = value as Record<string, unknown>
  if (typeof video.video_id !== 'string' || typeof video.title !== 'string') return null
  return {
    video_id: video.video_id,
    title: video.title,
    url: typeof video.url === 'string' ? video.url : `https://www.youtube.com/watch?v=${video.video_id}`,
    channel_id: typeof video.channel_id === 'string' ? video.channel_id : '',
    channel_title: typeof video.channel_title === 'string' ? video.channel_title : '',
    published_at: typeof video.published_at === 'string' ? video.published_at : null,
    thumbnail_url: typeof video.thumbnail_url === 'string' ? video.thumbnail_url : null,
    view_count: typeof video.view_count === 'number' ? video.view_count : null,
    like_count: typeof video.like_count === 'number' ? video.like_count : null,
    comment_count: typeof video.comment_count === 'number' ? video.comment_count : null,
    duration_seconds: typeof video.duration_seconds === 'number' ? video.duration_seconds : null,
    description: typeof video.description === 'string' ? video.description : null,
    tags: Array.isArray(video.tags) ? video.tags : [],
    source: 'saved_snapshot',
  }
}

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
    const channelIdInput = typeof body.channel_id === 'string' ? body.channel_id.trim() : ''
    const channelReferenceRaw =
      typeof body.youtube_channel === 'string'
        ? body.youtube_channel.trim()
        : typeof body.channel_url === 'string'
          ? body.channel_url.trim()
          : typeof body.channel === 'string'
            ? body.channel.trim()
            : ''
    if (!channelIdInput && !channelReferenceRaw) {
      throw new HttpError('Informe o channel_id ou o link/@handle/ID de um canal do YouTube.', 400)
    }

    let channelId = channelIdInput
    let channel: Record<string, unknown> | null = null
    let channelCreatedFromReference = false
    if (channelId) {
      const { data: found, error: channelError } = await auth.client
        .from('channels')
        .select('*')
        .eq('id', channelId)
        .maybeSingle()
      if (channelError) throw new HttpError('Não foi possível carregar o canal.', 500)
      if (!found) throw new HttpError('Canal não encontrado.', 404)
      channel = found as Record<string, unknown>
    } else {
      const reference = channelReferenceRaw
      // Resolução oficial validada (URL /channel, /@handle, /c, /user ou ID) via camada central.
      const resolvedReference = await resolveChannelReference(reference)
      const youtubeId = resolvedReference.youtube_channel_id
      const handle = resolvedReference.handle
      const url = resolvedReference.url
      const { data: existing, error: existingError } = await auth.client
        .from('channels')
        .select('*')
        .eq('youtube_channel_id', youtubeId)
        .maybeSingle()
      if (existingError) throw new HttpError('Não foi possível localizar o canal cadastrado.', 500)
      if (existing) {
        channel = existing as Record<string, unknown>
        channelId = existing.id as string
      } else {
        const { data: inserted, error: insertChannelError } = await auth.client
          .from('channels')
          .insert({
            user_id: auth.user.id,
            youtube_channel_id: youtubeId,
            title: resolvedReference.title ?? handle ?? reference,
            handle,
            url,
            is_owned: false,
          })
          .select('*')
          .single()
        if (insertChannelError || !inserted) {
          throw new HttpError('Não foi possível cadastrar automaticamente o canal informado.', 500)
        }
        channel = inserted as Record<string, unknown>
        channelId = inserted.id as string
        channelCreatedFromReference = true
      }
    }

    const { data: settings } = await auth.client
      .from('channel_settings')
      .select('*')
      .eq('channel_id', channelId)
      .maybeSingle()

    // Reaproveita vídeos reais do último snapshot do canal (se existirem)
    let snapshotVideos: Record<string, unknown>[] = []
    const { data: monitor } = await auth.client
      .from('channel_monitors')
      .select('id')
      .eq('channel_id', channelId)
      .maybeSingle()
    if (monitor?.id) {
      const { data: snapshot } = await auth.client
        .from('channel_snapshots')
        .select('raw_data')
        .eq('monitor_id', monitor.id)
        .order('captured_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      const raw = snapshot?.raw_data
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        const videos = (raw as Record<string, unknown>).videos
        if (Array.isArray(videos)) {
          snapshotVideos = videos
            .map(mapSnapshotVideo)
            .filter((video): video is Record<string, unknown> => video !== null)
        }
      }
    }

    // Concorrentes já cadastrados pelo usuário entram como candidatos conhecidos
    const { data: knownCompetitors } = await auth.client
      .from('channels')
      .select('youtube_channel_id')
      .eq('is_owned', false)
      .not('youtube_channel_id', 'is', null)
      .limit(10)
    const knownCompetitorIds = Array.from(
      new Set(
        (knownCompetitors ?? [])
          .map((item) => item.youtube_channel_id)
          .filter((id): id is string => typeof id === 'string' && id.length > 0),
      ),
    )

    const now = new Date().toISOString()
    const { data: created, error: insertError } = await auth.client
      .from('research_runs')
      .insert({
        user_id: auth.user.id,
        channel_id: channelId,
        kind: 'channel_map',
        query: `Mapa de mercado: ${channel.title}`,
        // channel_id below is always resolved (existing or auto-registered)
        parameters: {
          action: 'channel_market_map',
          criteria: MAP_CRITERIA,
          sources: ['youtube_data_api_v3', 'deepseek', 'snapshots', 'known_competitors'],
        },
        status: 'running',
        started_at: now,
      })
      .select('*')
      .single()
    if (insertError || !created) {
      if (
        insertError?.code === '23505' ||
        String(insertError?.message ?? '').toLowerCase().includes('duplicate')
      ) {
        throw new HttpError(
          'Já existe um mapa de mercado em andamento para este canal. Aguarde a conclusão antes de iniciar outro.',
          409,
        )
      }
      throw new HttpError('Não foi possível registrar o mapa de mercado no histórico.', 500)
    }
    runId = created.id as string

    // 1. Dados reais do canal selecionado
    const youtubeChannelId = await resolveYoutubeChannelId(channel)
    const selectedChannel = await fetchSelectedChannel(youtubeChannelId, snapshotVideos)

    // 2. Classificação editorial do segmento (DeepSeek sobre dados reais)
    const classified = await classifyChannelSegment({
      channel: selectedChannel,
      channelRow: channel,
      settings: settings ?? null,
      videos: selectedChannel.videos,
    })
    const segment = classified.segment
    const channelIdentityUpdate: Record<string, unknown> = {}
    // Só propaga o nicho identificado para o canal quando a classificação não é explicitamente incerta.
    if (segment.confidence !== 'baixa' && segment.main_segment.trim()) {
      channelIdentityUpdate.niche = segment.main_segment
    }
    if (channelCreatedFromReference) {
      channelIdentityUpdate.title = selectedChannel.title
      channelIdentityUpdate.handle = selectedChannel.handle
      channelIdentityUpdate.url = selectedChannel.url
      channelIdentityUpdate.description = selectedChannel.description
      channelIdentityUpdate.thumbnail_url = selectedChannel.thumbnail_url
    }
    if (Object.keys(channelIdentityUpdate).length > 0) {
      const { error: channelUpdateError } = await auth.client
        .from('channels')
        .update(channelIdentityUpdate)
        .eq('id', channelId)
      if (channelUpdateError) {
        console.warn('market-map: não foi possível atualizar nicho/dados do canal', channelUpdateError.message)
      }
    }

    // 3. Descoberta de canais semelhantes via YouTube Data API
    const discovery = await discoverCandidates({
      segment,
      selectedYoutubeId: selectedChannel.youtube_channel_id,
      knownCompetitorIds,
    })
    const warnings = [...selectedChannel.warnings, ...discovery.warnings]

    // 4. Seleção inteligente + análise de oportunidades (DeepSeek sobre dados reais)
    let analysis: MarketMapAnalysis = {
      channels: [],
      videos: [],
      themes: [],
      formats_with_potential: [],
      small_channels_with_results: [],
      underexplored_topics: [],
      opportunities: [],
      risks: [],
      next_data_to_collect: [],
    }
    let analysisCompat: Record<string, unknown> | null = null
    let selectionModel: string | null = null
    let selectionUsage: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } | null = null

    if (discovery.candidates.length > 0) {
      const selected = await selectAndAnalyzeMarket({
        selectedChannel,
        segment,
        candidates: discovery.candidates,
        criteria: MAP_CRITERIA,
      })
      analysis = selected.analysis
      analysisCompat = selected.analysis_compat
      selectionModel = selected.model
      selectionUsage = selected.usage
    } else {
      warnings.push(
        'Nenhum canal semelhante foi encontrado nas buscas da YouTube Data API para este segmento.',
      )
      analysisCompat = {
        summary:
          segment.editorial_summary ||
          `Segmento identificado: ${segment.main_segment}. Nenhum canal semelhante foi encontrado nas buscas realizadas.`,
        themes: [],
        keywords: [],
        opportunities: [],
        risks: ['Nenhum canal candidato encontrado para validar oportunidades.'],
        next_data_to_collect: [
          'Tentar consultas de segmento mais amplas ou cadastrar concorrentes conhecidos para o Radar aproveitar.',
        ],
      }
    }

    const summary =
      segment.editorial_summary ||
      `Mapa de mercado de ${selectedChannel.title}: segmento "${segment.main_segment}", ${analysis.channels.length} canal(is) semelhante(s) e ${analysis.videos.length} vídeo(s) relevante(s).`

    const directCompetitors = analysis.channels.filter(
      (item) => item.channel_category === 'direct_competitor',
    )
    const formatReferences = analysis.channels.filter(
      (item) => item.channel_category === 'format_reference',
    )
    const uniqueStrings = (values: unknown[]): string[] => centralUniqueStrings(values, 30, 240)
    const observedIdentity = buildObservedIdentity({
      videos: selectedChannel.videos,
      cadence: segment.cadence,
    })
    const baseProfile = {
      schema_version: 2,
      generated_at: new Date().toISOString(),
      channel: {
        db_channel_id: channelId,
        youtube_channel_id: selectedChannel.youtube_channel_id,
        title: selectedChannel.title,
        handle: selectedChannel.handle,
        description: selectedChannel.description,
        country: selectedChannel.country,
        published_at: selectedChannel.published_at,
        subscriber_count: selectedChannel.subscriber_count,
        hidden_subscriber_count: selectedChannel.hidden_subscriber_count,
        video_count: selectedChannel.video_count,
        view_count: selectedChannel.view_count,
        is_owned: channel.is_owned === true,
      },
      main_niche: segment.main_segment,
      niche: segment.main_segment,
      subniches: segment.subsegments,
      recurring_themes: uniqueStrings([
        ...segment.recurring_themes,
        ...analysis.themes.map((item) => item.name),
      ]),
      editorial_pillars: segment.editorial_pillars,
      secondary_topics: segment.secondary_topics,
      content_formats: segment.content_formats,
      narrative_visual_characteristics: segment.narrative_visual_characteristics,
      narrative_types: segment.narrative_types,
      title_characteristics: segment.title_characteristics,
      thumbnail_characteristics: segment.thumbnail_characteristics,
      visual_style: segment.visual_style,
      language_style: segment.language_style,
      editorial_identity: segment.editorial_identity,
      audience: segment.audience_characteristics,
      competing_channels_and_formats: segment.competing_channels_and_formats,
      adjacent_channels_and_formats: segment.adjacent_channels_and_formats,
      potential_topics: uniqueStrings([
        ...segment.potential_topics,
        ...analysis.underexplored_topics.map((item) => item.topic),
        ...analysis.opportunities.map((item) => item.title),
      ]),
      language: segment.language,
      market_region: segment.market_region || null,
      usual_duration_minutes: segment.cadence.most_common_duration_minutes,
      posting_frequency: segment.cadence.uploads_per_month !== null
        ? `${segment.cadence.uploads_per_month} uploads/mês (estimado pela amostra)`
        : null,
      cadence: segment.cadence,
      confidence: segment.confidence,
      confidence_reason: segment.confidence_reason,
      limitations: segment.limitations,
      evidence_items: segment.evidence_items,
      editorial_summary: segment.editorial_summary,
      search_queries: segment.search_queries,
      direct_queries: segment.search_queries,
      format_reference_queries: segment.format_reference_queries,
      adjacent_market_queries: segment.adjacent_market_queries,
      identity_observed: observedIdentity,
      identity_inferred: {
        main_segment: segment.main_segment,
        niche: segment.main_segment,
        subniches: segment.subsegments,
        editorial_concept: segment.editorial_identity,
        proposal: segment.editorial_summary,
        differential: null,
        audience: segment.audience_characteristics,
        language: segment.language,
        market_region: segment.market_region || null,
      },
      direct_competitor_ids: uniqueStrings(directCompetitors.map((item) => item.channel_id)),
      format_reference_ids: uniqueStrings(formatReferences.map((item) => item.channel_id)),
      market_intelligence: {
        potential_topics: uniqueStrings([
          ...segment.potential_topics,
          ...analysis.underexplored_topics.map((item) => item.topic),
        ]),
        formats_to_investigate: analysis.formats_with_potential.map((item) => item.format),
        underexplored_subjects: analysis.underexplored_topics.map((item) => item.topic),
        opportunities: analysis.opportunities.map((item) => item.title),
        limitations: segment.limitations,
      },
    }
    const channelProfile = sanitizeJsonSafe(
      normalizeEditorialProfile(baseProfile, channel, settings ?? null, segment),
    )

    const inputTokens =
      Number(classified.usage?.prompt_tokens ?? 0) + (selectionUsage?.prompt_tokens ?? 0)
    const outputTokens =
      Number(classified.usage?.completion_tokens ?? 0) + (selectionUsage?.completion_tokens ?? 0)

    const resultPayload = sanitizeJsonSafe({
      map_kind: 'channel_market_map',
      channel: {
        youtube_channel_id: selectedChannel.youtube_channel_id,
        db_channel_id: channelId,
        title: selectedChannel.title,
        handle: selectedChannel.handle,
        url: selectedChannel.url,
        description: selectedChannel.description,
        thumbnail_url: selectedChannel.thumbnail_url,
        country: selectedChannel.country,
        published_at: selectedChannel.published_at,
        subscriber_count: selectedChannel.subscriber_count,
        hidden_subscriber_count: selectedChannel.hidden_subscriber_count,
        video_count: selectedChannel.video_count,
        view_count: selectedChannel.view_count,
        is_owned: channel.is_owned === true,
      },
      channel_profile: channelProfile,
      segment,
      criteria: MAP_CRITERIA,
      channels: analysis.channels,
      videos: analysis.videos,
      themes: analysis.themes,
      formats_with_potential: analysis.formats_with_potential,
      small_channels_with_results: analysis.small_channels_with_results,
      underexplored_topics: analysis.underexplored_topics,
      opportunities: analysis.opportunities,
      risks: analysis.risks,
      next_data_to_collect: analysis.next_data_to_collect,
      analysis: analysisCompat,
      warnings,
      sources_summary: {
        ...discovery.stats,
        selected_channel_videos: selectedChannel.videos.length,
        selected_channel_snapshot_fallback: selectedChannel.used_snapshot_fallback,
        known_competitors_considered: knownCompetitorIds.length,
        deepseek_model: selectionModel ?? classified.model,
      },
      generated_at: new Date().toISOString(),
    }) as Record<string, unknown>

    const { data: updated, error: updateError } = await auth.client
      .from('research_runs')
      .update({
        status: 'completed',
        summary: summary.slice(0, 4000),
        result: resultPayload,
        model: selectionModel ?? classified.model,
        input_tokens: inputTokens || null,
        output_tokens: outputTokens || null,
        completed_at: new Date().toISOString(),
        error_message: null,
      })
      .eq('id', created.id)
      .select('*')
      .single()
    if (updateError || !updated) {
      console.error('market-map: falha ao salvar resultado', updateError?.message)
      throw new HttpError('Não foi possível salvar o mapa de mercado no histórico.', 500)
    }

    await logOperation(auth.client, {
      userId: auth.user.id,
      action: 'market_map.completed',
      entityType: 'research_run',
      entityId: runId,
      status: 'success',
      detail: {
        channel_id: channelId,
        segment: segment.main_segment,
        confidence: segment.confidence,
        channels: analysis.channels.length,
        direct_competitors: directCompetitors.length,
        format_references: formatReferences.length,
        videos: analysis.videos.length,
        opportunities: analysis.opportunities.length,
        warnings: warnings.length,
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
        action: 'market_map.failed',
        entityType: 'research_run',
        entityId: runId,
        status: 'error',
        detail: { error: message.slice(0, 300) },
      })
    }
    if (error instanceof HttpError) {
      return errorResponse(error.message, error.status, error.details)
    }
    console.error('market-map: erro inesperado', message)
    return errorResponse('Erro interno ao gerar o mapa de mercado do canal.', 500)
  }
})
