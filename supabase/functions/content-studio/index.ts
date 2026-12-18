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
  loadChannelContext,
  parseModelJsonObject,
} from '../_shared/studioHelpers.ts'

type StoryChunk = {
  index: number
  narration: string
  words: number
}

type SentenceSlice = { start: number; end: number; words: number }

function splitIntoSentences(text: string): SentenceSlice[] {
  const slices: SentenceSlice[] = []
  const regex = /[^.!?…\n]+(?:[.!?…]+|\n|$)/g
  let match: RegExpExecArray | null
  while ((match = regex.exec(text)) !== null) {
    const raw = match[0]
    const trimmed = raw.trim()
    if (!trimmed) continue
    const start = match.index + raw.indexOf(trimmed)
    const end = start + trimmed.length
    slices.push({ start, end, words: trimmed.split(/\s+/).filter(Boolean).length })
  }
  if (slices.length === 0 && text.trim()) {
    const trimmed = text.trim()
    const start = text.indexOf(trimmed)
    slices.push({ start, end: start + trimmed.length, words: trimmed.split(/\s+/).filter(Boolean).length })
  }
  return slices
}

function buildChunks(text: string, targetWords: number, maxChars: number): StoryChunk[] {
  const slices = splitIntoSentences(text)
  const chunks: string[] = []
  let chunkStart: number | null = null
  let chunkEnd: number | null = null
  let currentWords = 0
  let currentSegments = 0
  const flush = () => {
    if (chunkStart === null || chunkEnd === null) return
    const narration = text.slice(chunkStart, chunkEnd).trim()
    if (narration) chunks.push(narration)
    chunkStart = null
    chunkEnd = null
    currentWords = 0
    currentSegments = 0
  }
  for (const slice of slices) {
    const candidateLength =
      chunkStart === null || chunkEnd === null
        ? slice.end - slice.start
        : slice.end - chunkStart
    const shouldFlush =
      chunkStart !== null &&
      (currentWords + slice.words > targetWords ||
        currentSegments >= 4 ||
        candidateLength > maxChars)
    if (shouldFlush) flush()
    if (chunkStart === null) chunkStart = slice.start
    chunkEnd = slice.end
    currentWords += slice.words
    currentSegments += 1
  }
  flush()
  return chunks.map((narration, index) => ({
    index,
    narration,
    words: narration.split(/\s+/).filter(Boolean).length,
  }))
}

function chunkScript(body: string): StoryChunk[] {
  let targetWords = 45
  let chunks = buildChunks(body, targetWords, 900)
  let guard = 0
  while (chunks.length > 25 && guard < 8) {
    targetWords = Math.round(targetWords * 1.35)
    chunks = buildChunks(body, targetWords, Math.round(900 * 1.35))
    guard += 1
  }
  return chunks
}

async function nextScriptVersion(client: SupabaseClient, projectId: string): Promise<number> {
  const { data } = await client
    .from('scripts')
    .select('version')
    .eq('project_id', projectId)
    .order('version', { ascending: false })
    .limit(1)
    .maybeSingle()
  const current = typeof data?.version === 'number' ? data.version : 0
  return current + 1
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

    // -------------------------------------------------------------------------
    // Gerar roteiro completo
    // -------------------------------------------------------------------------
    if (action === 'generate_script') {
      const projectId = typeof body.project_id === 'string' ? body.project_id.trim() : ''
      if (!projectId) throw new HttpError('Informe o project_id.', 400)

      const { data: project, error: projectError } = await auth.client
        .from('video_projects')
        .select('*')
        .eq('id', projectId)
        .maybeSingle()
      if (projectError) throw new HttpError('Não foi possível carregar o projeto.', 500)
      if (!project) throw new HttpError('Projeto não encontrado.', 404)

      const channel = await loadChannelContext(
        auth.client,
        (project.channel_id as string | null) ?? null,
      )

      let ideaContext: Record<string, unknown> | null = null
      if (typeof body.idea_id === 'string' && body.idea_id.trim()) {
        const { data: idea } = await auth.client
          .from('content_ideas')
          .select('*')
          .eq('id', body.idea_id.trim())
          .maybeSingle()
        if (!idea) throw new HttpError('Ideia selecionada não encontrada.', 404)
        ideaContext = {
          title: idea.title,
          hook: idea.hook,
          angle: idea.angle,
          rationale: idea.rationale,
          analysis: idea.analysis,
        }
      }

      const language = cleanText(body.language, 24) || channel.language || 'pt-BR'
      const duration = clampInt(body.duration_minutes, 1, 45, channel.duration_minutes ?? 10)
      const topic =
        cleanText(body.topic, 300) ||
        (project.title as string) ||
        'Vídeo para o canal'

      const scriptSystem = `${buildSystemPrompt(getAgent('script-writer'), 'json')}

Você está gerando um roteiro completo no Estúdio de Roteiros.
Respeite rigorosamente as configurações e a identidade editorial do canal (channel_profile, identity_declared, identity_observed, identity_inferred, editorial_identity, editorial_pillars, narrative_visual_characteristics, nicho, público-alvo, tom de voz, idioma e pilares) e o idioma solicitado: ${language}. Quando houver identidade declarada e amostra pequena de vídeos, priorize a identidade declarada.
Se a ideia vinculada tiver premissa, development_summary, differentiation e reference_analysis, siga a ideia aprovada e mantenha coerência com a identidade do canal. Se houver um vídeo de referência (idea.analysis.reference), use-o SOMENTE como referência de mercado: NÃO copie título, roteiro, personagens, thumbnail, desenvolvimento narrativo específico nem estrutura criativa particular da referência.
Duração alvo: aproximadamente ${duration} minutos (cerca de ${duration * 135} palavras no corpo do roteiro).
Estrutura obrigatória: introdução/gancho, desenvolvimento com transições, clímax/payoff e conclusão com CTA. Trabalhe retenção, curiosidade e ritmo narrativo.
Nunca invente estatísticas, estudos, fontes ou dados de mercado; quando um dado factual for necessário e não estiver no contexto, escreva "[DADO A CONFIRMAR]".
Retorne exclusivamente JSON:
{
  "title": "título de trabalho do vídeo",
  "hook": "gancho de abertura",
  "outline": [{ "section": "Introdução", "summary": "resumo do bloco", "estimated_seconds": 30 }],
  "body": "roteiro completo apenas com a narração em linguagem falada (sem marcações técnicas), organizado em parágrafos",
  "estimated_duration_seconds": ${duration * 60}
}`

      const result = await deepseekChat({
        messages: [
          { role: 'system', content: scriptSystem },
          {
            role: 'user',
            content: `Dados reais do projeto e do canal:\n${JSON.stringify(
              {
                project: {
                  title: project.title,
                  format: project.format,
                  content_type: project.content_type,
                  niche: project.niche,
                  target_keyword: project.target_keyword,
                  status: project.status,
                  strategy: project.strategy,
                },
                channel,
                idea: ideaContext,
                topic,
                language,
                duration_minutes: duration,
              },
              null,
              2,
            )}`,
          },
        ],
        responseFormat: 'json',
        temperature: 0.55,
        maxTokens: 7500,
      })

      const parsed = parseModelJsonObject(result.content)
      const scriptTitle = cleanText(parsed.title, 240) || topic
      const hook = cleanText(parsed.hook, 1200) || null
      const scriptBody = cleanText(parsed.body, 60000)
      if (!scriptBody) {
        throw new HttpError(
          `A resposta do DeepSeek não contém o corpo do roteiro (finish_reason=${result.finishReason ?? 'desconhecido'}).`,
          502,
        )
      }
      const outline = Array.isArray(parsed.outline)
        ? parsed.outline
            .filter(
              (item): item is Record<string, unknown> =>
                typeof item === 'object' && item !== null && !Array.isArray(item),
            )
            .map((item) => ({
              section: cleanText(item.section, 160),
              summary: cleanText(item.summary, 600),
              estimated_seconds: clampInt(item.estimated_seconds, 5, 3600, 60),
            }))
            .filter((item) => item.section.length > 0)
        : []
      const estimatedSeconds =
        clampInt(parsed.estimated_duration_seconds, 30, 7200, duration * 60) || duration * 60
      const version = await nextScriptVersion(auth.client, projectId)

      const { data: script, error: insertError } = await auth.client
        .from('scripts')
        .insert({
          user_id: auth.user.id,
          project_id: projectId,
          version,
          status: 'draft',
          title: scriptTitle,
          hook,
          outline,
          body: scriptBody,
          estimated_duration_seconds: estimatedSeconds,
          seo: null,
          model: result.model,
        })
        .select('*')
        .single()
      if (insertError || !script) {
        throw new HttpError('Não foi possível salvar o roteiro.', 500)
      }

      if (['draft', 'research', 'strategy'].includes(project.status as string)) {
        await auth.client
          .from('video_projects')
          .update({ status: 'script', updated_at: new Date().toISOString() })
          .eq('id', projectId)
      }

      await logOperation(auth.client, {
        userId: auth.user.id,
        action: 'script.generated',
        entityType: 'script',
        entityId: script.id as string,
        status: 'success',
        detail: { project_id: projectId, version, model: result.model },
      })

      return jsonResponse({ script, model: result.model })
    }

    // -------------------------------------------------------------------------
    // Gerar pacote de publicação + thumbnail
    // -------------------------------------------------------------------------
    if (action === 'generate_publication') {
      const scriptId = typeof body.script_id === 'string' ? body.script_id.trim() : ''
      if (!scriptId) throw new HttpError('Informe o script_id.', 400)
      const { data: script, error: scriptError } = await auth.client
        .from('scripts')
        .select('*')
        .eq('id', scriptId)
        .maybeSingle()
      if (scriptError) throw new HttpError('Não foi possível carregar o roteiro.', 500)
      if (!script) throw new HttpError('Roteiro não encontrado.', 404)

      const { data: project } = await auth.client
        .from('video_projects')
        .select('*')
        .eq('id', script.project_id)
        .maybeSingle()
      const channel = await loadChannelContext(
        auth.client,
        (project?.channel_id as string | null) ?? null,
      )

      const publicationSystem = `${buildSystemPrompt(getAgent('title-seo-specialist'), 'json')}

Você também atua como diretor de thumbnails (${getAgent('thumbnail-prompt-artist').name}). Produza o pacote de publicação de um vídeo alinhando título, thumbnail e promessa do roteiro.
Use a inteligência editorial central do canal em "channel" (channel_profile, identity_declared, identity_observed, identity_inferred, editorial_identity, editorial_pillars, visual_style, title_characteristics, thumbnail_characteristics, narrative_visual_characteristics): mantenha coerência de posicionamento, estilo visual, personagem recorrente e padrões de título/thumbnail identificados. Quando houver identidade declarada e amostra pequena de vídeos, priorize a identidade declarada.
Idioma dos materiais: ${channel.language}. Nunca invente dados, números ou promessas que não estejam no roteiro.
Retorne exclusivamente JSON:
{
  "title_variants": ["5 a 8 títulos estratégicos"],
  "description": "descrição completa pronta para publicação, com CTA e capítulos se fizer sentido",
  "cta": "chamada para ação principal",
  "keywords": ["palavras-chave relacionadas"],
  "tags": ["tags para YouTube"],
  "hashtags": ["#hashtag"],
  "thumbnail_concepts": [
    { "concept": "conceito visual", "rationale": "ligação com título e promessa do vídeo", "prompt": "prompt detalhado em inglês pronto para geração de imagem", "negative_prompt": "prompt negativo em inglês" }
  ]
}
Produza de 2 a 4 conceitos de thumbnail com prompts detalhados em inglês.`

      const result = await deepseekChat({
        messages: [
          { role: 'system', content: publicationSystem },
          {
            role: 'user',
            content: JSON.stringify(
              {
                channel,
                project: project
                  ? {
                      title: project.title,
                      target_keyword: project.target_keyword,
                      niche: project.niche,
                      format: project.format,
                    }
                  : null,
                script: {
                  title: script.title,
                  hook: script.hook,
                  outline: script.outline,
                  body: typeof script.body === 'string' ? script.body.slice(0, 14000) : '',
                },
              },
              null,
              2,
            ),
          },
        ],
        responseFormat: 'json',
        temperature: 0.55,
        maxTokens: 4200,
      })

      const parsed = parseModelJsonObject(result.content)
      const titleVariants = cleanStringList(parsed.title_variants, 8, 220)
      const description = cleanText(parsed.description, 8000)
      if (titleVariants.length === 0 || !description) {
        throw new HttpError('O DeepSeek não retornou títulos e descrição válidos para publicação.', 502)
      }
      const rawConcepts = Array.isArray(parsed.thumbnail_concepts)
        ? parsed.thumbnail_concepts
            .filter(
              (item): item is Record<string, unknown> =>
                typeof item === 'object' && item !== null && !Array.isArray(item),
            )
            .map((item) => ({
              concept: cleanText(item.concept, 300),
              rationale: cleanText(item.rationale, 800),
              prompt: cleanText(item.prompt, 2500),
              negative_prompt: cleanText(item.negative_prompt, 1000),
            }))
            .filter((item) => item.concept.length > 0 && item.prompt.length > 0)
            .slice(0, 5)
        : []
      const thumbnailConcepts =
        rawConcepts.length > 0
          ? rawConcepts
          : cleanStringList(parsed.thumbnail_prompts, 5, 2500).map((prompt) => ({
              concept: 'Thumbnail principal',
              rationale: '',
              prompt,
              negative_prompt: '',
            }))
      if (thumbnailConcepts.length === 0) {
        throw new HttpError('O DeepSeek não retornou conceitos/prompts de thumbnail.', 502)
      }
      const hashtags = cleanStringList(parsed.hashtags, 12, 80).map((tag) =>
        tag.startsWith('#') ? tag : `#${tag}`,
      )
      const seo = {
        title_variants: titleVariants,
        description,
        cta: cleanText(parsed.cta, 600),
        keywords: cleanStringList(parsed.keywords, 20, 160),
        tags: cleanStringList(parsed.tags, 25, 160),
        hashtags,
        thumbnail_concepts: thumbnailConcepts,
        thumbnail_prompts: thumbnailConcepts.map((item) => item.prompt),
        generated_at: new Date().toISOString(),
        model: result.model,
      }

      const { data: updated, error: updateError } = await auth.client
        .from('scripts')
        .update({ seo, updated_at: new Date().toISOString() })
        .eq('id', scriptId)
        .select('*')
        .single()
      if (updateError || !updated) {
        throw new HttpError('Não foi possível salvar o pacote de publicação.', 500)
      }

      await logOperation(auth.client, {
        userId: auth.user.id,
        action: 'script.publication_generated',
        entityType: 'script',
        entityId: scriptId,
        status: 'success',
        detail: { model: result.model, thumbnail_concepts: thumbnailConcepts.length },
      })

      return jsonResponse({ script: updated, model: result.model })
    }

    // -------------------------------------------------------------------------
    // Gerar storyboard (narração exata preservada por chunks)
    // -------------------------------------------------------------------------
    if (action === 'generate_storyboard') {
      const scriptId = typeof body.script_id === 'string' ? body.script_id.trim() : ''
      if (!scriptId) throw new HttpError('Informe o script_id.', 400)
      const { data: script, error: scriptError } = await auth.client
        .from('scripts')
        .select('*')
        .eq('id', scriptId)
        .maybeSingle()
      if (scriptError) throw new HttpError('Não foi possível carregar o roteiro.', 500)
      if (!script) throw new HttpError('Roteiro não encontrado.', 404)
      const narrationText = typeof script.body === 'string' ? script.body.trim() : ''
      if (narrationText.length < 20) {
        throw new HttpError('O roteiro precisa ter narração suficiente para gerar o storyboard.', 400)
      }

      const { data: project } = await auth.client
        .from('video_projects')
        .select('*')
        .eq('id', script.project_id)
        .maybeSingle()
      const channel = await loadChannelContext(
        auth.client,
        (project?.channel_id as string | null) ?? null,
      )
      const chunks = chunkScript(narrationText)
      if (chunks.length === 0) {
        throw new HttpError('Não foi possível dividir o roteiro em cenas.', 400)
      }

      const storyboardSystem = `${buildSystemPrompt(getAgent('storyboard-director'), 'json')}

Você está gerando o storyboard de um roteiro existente. A narração de cada cena já foi dividida pelo servidor e será mantida EXATAMENTE como enviada; você deve criar apenas o material visual correspondente a cada trecho.
Respeite a inteligência editorial/visual central do canal em "channel" (channel_profile, identity_declared, identity_observed, identity_inferred, visual_style, narrative_visual_characteristics, narrative_types, editorial_identity): mantenha personagens recorrentes, estilo visual, formato narrativo e universidade editorial identificados; quando houver identidade declarada e amostra pequena, priorize a identidade declarada.
Crie um guia visual consistente ("style_bible": estilo, paleta, personagens recorrentes, ambientação) e use os mesmos descritores em todas as cenas para manter coerência.
Para cada item de "scenes" (mesmo índice de "index" recebido), produza:
- visual_description: descrição objetiva do que aparece na tela, diretamente relacionada ao trecho narrado;
- image_prompt: prompt detalhado em inglês, pronto para modelo de geração de imagem, sem texto ou marcas d'água;
- negative_prompt: em inglês;
- camera_notes: movimento/enquadramento/transição;
- duration_seconds: estimativa inteira em segundos (≥ 3).
Retorne exclusivamente JSON:
{
  "style_bible": "guia visual consistente",
  "scenes": [
    { "index": 0, "visual_description": "...", "image_prompt": "...", "negative_prompt": "...", "camera_notes": "...", "duration_seconds": 8 }
  ]
}`

      const result = await deepseekChat({
        messages: [
          { role: 'system', content: storyboardSystem },
          {
            role: 'user',
            content: JSON.stringify(
              {
                channel,
                script_title: script.title,
                hook: script.hook,
                total_chunks: chunks.length,
                chunks: chunks.map((chunk) => ({
                  index: chunk.index,
                  narration: chunk.narration,
                  words: chunk.words,
                })),
              },
              null,
              2,
            ),
          },
        ],
        responseFormat: 'json',
        temperature: 0.5,
        maxTokens: 7500,
      })

      const parsed = parseModelJsonObject(result.content)
      const rawScenes = Array.isArray(parsed.scenes)
        ? parsed.scenes.filter(
            (item): item is Record<string, unknown> =>
              typeof item === 'object' && item !== null && !Array.isArray(item),
          )
        : []
      const sceneByIndex = new Map<number, Record<string, unknown>>()
      for (const scene of rawScenes) {
        const index = cleanNumber(scene.index)
        if (index !== null) sceneByIndex.set(Math.trunc(index), scene)
      }

      const styleBible = cleanText(parsed.style_bible, 1200)
      const normalizedScenes = chunks.map((chunk) => {
        const raw = sceneByIndex.get(chunk.index)
        const visualDescription = cleanText(raw?.visual_description, 1500)
        const imagePrompt = cleanText(raw?.image_prompt, 3000)
        if (!raw || !visualDescription || !imagePrompt) {
          throw new HttpError(
            `O storyboard gerado está incompleto: a cena ${chunk.index + 1} não recebeu descrição visual e prompt de imagem correspondentes à narração.`,
            502,
          )
        }
        const wordBased = Math.max(3, Math.round(chunk.words / 2.5))
        const duration = clampInt(raw.duration_seconds, 3, 120, wordBased)
        return {
          user_id: auth.user.id,
          script_id: scriptId,
          position: chunk.index + 1,
          narration: chunk.narration,
          visual_description: visualDescription,
          image_prompt: imagePrompt,
          negative_prompt: cleanText(raw.negative_prompt, 1200) || null,
          camera_notes: cleanText(raw.camera_notes, 600) || null,
          duration_seconds: duration,
        }
      })

      const { error: deleteError } = await auth.client
        .from('scenes')
        .delete()
        .eq('script_id', scriptId)
      if (deleteError) throw new HttpError('Não foi possível substituir o storyboard anterior.', 500)

      const { data: insertedScenes, error: insertError } = await auth.client
        .from('scenes')
        .insert(normalizedScenes)
        .select('*')
        .order('position', { ascending: true })
      if (insertError || !insertedScenes) {
        throw new HttpError('Não foi possível salvar o storyboard.', 500)
      }

      const seoUpdate =
        styleBible && script.seo && typeof script.seo === 'object' && !Array.isArray(script.seo)
          ? { ...(script.seo as Record<string, unknown>), storyboard_style_bible: styleBible }
          : styleBible
            ? { storyboard_style_bible: styleBible }
            : null
      if (seoUpdate) {
        await auth.client
          .from('scripts')
          .update({ seo: seoUpdate, updated_at: new Date().toISOString() })
          .eq('id', scriptId)
      }

      await logOperation(auth.client, {
        userId: auth.user.id,
        action: 'storyboard.generated',
        entityType: 'script',
        entityId: scriptId,
        status: 'success',
        detail: { scenes: normalizedScenes.length, model: result.model },
      })

      return jsonResponse({ scenes: insertedScenes, model: result.model, style_bible: styleBible })
    }

    // -------------------------------------------------------------------------
    // Reordenar cenas (duas fases para respeitar unique(script_id, position))
    // -------------------------------------------------------------------------
    if (action === 'reorder_scenes') {
      const scriptId = typeof body.script_id === 'string' ? body.script_id.trim() : ''
      const sceneIds = Array.isArray(body.scene_ids)
        ? body.scene_ids.filter((id): id is string => typeof id === 'string')
        : []
      if (!scriptId || sceneIds.length === 0) {
        throw new HttpError('Informe script_id e scene_ids.', 400)
      }
      const { data: existingScenes, error: scenesError } = await auth.client
        .from('scenes')
        .select('id')
        .eq('script_id', scriptId)
      if (scenesError) throw new HttpError('Não foi possível carregar as cenas.', 500)
      const existingIds = new Set((existingScenes ?? []).map((scene) => scene.id as string))
      if (existingIds.size !== sceneIds.length || sceneIds.some((id) => !existingIds.has(id))) {
        throw new HttpError('A lista de cenas não corresponde ao storyboard atual.', 400)
      }
      const offset = 10000
      for (let index = 0; index < sceneIds.length; index += 1) {
        const { error } = await auth.client
          .from('scenes')
          .update({ position: offset + index, updated_at: new Date().toISOString() })
          .eq('id', sceneIds[index])
        if (error) throw new HttpError('Não foi possível reordenar as cenas.', 500)
      }
      for (let index = 0; index < sceneIds.length; index += 1) {
        const { error } = await auth.client
          .from('scenes')
          .update({ position: index + 1, updated_at: new Date().toISOString() })
          .eq('id', sceneIds[index])
        if (error) throw new HttpError('Não foi possível reordenar as cenas.', 500)
      }
      const { data: updatedScenes } = await auth.client
        .from('scenes')
        .select('*')
        .eq('script_id', scriptId)
        .order('position', { ascending: true })
      return jsonResponse({ scenes: updatedScenes ?? [] })
    }

    throw new HttpError(
      'Ação inválida. Use "generate_script", "generate_publication", "generate_storyboard" ou "reorder_scenes".',
      400,
    )
  } catch (error) {
    if (error instanceof HttpError) {
      return errorResponse(error.message, error.status, error.details)
    }
    console.error('content-studio: erro inesperado', sanitizeErrorMessage(error))
    if (client && userId) {
      await logOperation(client, {
        userId,
        action: `content_studio.${action}`,
        entityType: 'script',
        status: 'error',
        detail: { error: sanitizeErrorMessage(error).slice(0, 300) },
      })
    }
    return errorResponse('Erro interno no estúdio de conteúdo.', 500)
  }
})
