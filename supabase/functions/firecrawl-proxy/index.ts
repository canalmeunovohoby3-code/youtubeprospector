import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import { requireUser } from '../_shared/auth.ts'
import { firecrawlRequest } from '../_shared/firecrawl.ts'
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

const ALLOWED_FORMATS = new Set(['markdown', 'html', 'rawHtml', 'links'])

Deno.serve(async (req) => {
  const preflight = handleOptions(req)
  if (preflight) return preflight
  if (req.method !== 'POST') return methodNotAllowed()

  let userId: string | null = null
  let client: SupabaseClient | null = null
  let action = 'unknown'
  let logDetail: Record<string, unknown> = {}
  const startedAt = Date.now()

  try {
    const auth = await requireUser(req)
    userId = auth.user.id
    client = auth.client

    const body = await readJsonBody(req)
    action = typeof body.action === 'string' ? body.action.trim() : ''

    if (action === 'scrape') {
      const url = typeof body.url === 'string' ? body.url.trim() : ''
      if (!url) throw new HttpError('O campo "url" é obrigatório.', 400)
      let parsedUrl: URL
      try {
        parsedUrl = new URL(url)
      } catch {
        throw new HttpError('URL inválida.', 400)
      }
      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        throw new HttpError('A URL deve usar http:// ou https://', 400)
      }

      const rawOptions =
        body.options && typeof body.options === 'object' && !Array.isArray(body.options)
          ? (body.options as Record<string, unknown>)
          : {}

      let formats: string[] = ['markdown']
      if (Array.isArray(rawOptions.formats)) {
        const requested = rawOptions.formats.filter(
          (item): item is string => typeof item === 'string' && ALLOWED_FORMATS.has(item),
        )
        if (requested.length === 0) {
          throw new HttpError('Formatos permitidos: markdown, html, rawHtml, links.', 400)
        }
        formats = requested.slice(0, 4)
      }

      const onlyMainContent =
        typeof rawOptions.onlyMainContent === 'boolean' ? rawOptions.onlyMainContent : true

      logDetail = { url: parsedUrl.toString(), formats }
      const result = await firecrawlRequest<Record<string, unknown>>('/v2/scrape', {
        url: parsedUrl.toString(),
        formats,
        onlyMainContent,
      })

      await logOperation(client, {
        userId: auth.user.id,
        action: 'firecrawl.scrape',
        entityType: 'integration',
        status: 'success',
        detail: { ...logDetail, keyIndex: result.keyIndex, duration_ms: Date.now() - startedAt },
      })

      return jsonResponse({ ...result.data, keyIndex: result.keyIndex })
    }

    if (action === 'search') {
      const query = typeof body.query === 'string' ? body.query.trim() : ''
      if (!query) throw new HttpError('O campo "query" é obrigatório.', 400)
      if (query.length > 300) throw new HttpError('A consulta excede o limite de 300 caracteres.', 400)

      const rawLimit = typeof body.limit === 'number' ? body.limit : 5
      const limit = Math.min(10, Math.max(1, Math.round(rawLimit)))

      logDetail = { query, limit }
      const result = await firecrawlRequest<Record<string, unknown>>('/v2/search', {
        query,
        limit,
      })

      await logOperation(client, {
        userId: auth.user.id,
        action: 'firecrawl.search',
        entityType: 'integration',
        status: 'success',
        detail: { ...logDetail, keyIndex: result.keyIndex, duration_ms: Date.now() - startedAt },
      })

      return jsonResponse({ ...result.data, keyIndex: result.keyIndex })
    }

    throw new HttpError('Ação inválida. Use "scrape" ou "search".', 400)
  } catch (error) {
    if (client && userId) {
      await logOperation(client, {
        userId,
        action: `firecrawl.${action}`,
        entityType: 'integration',
        status: 'error',
        detail: {
          ...logDetail,
          duration_ms: Date.now() - startedAt,
          error: sanitizeErrorMessage(error).slice(0, 500),
          ...(error instanceof HttpError && error.details ? { key_attempts: error.details } : {}),
        },
      })
    }
    if (error instanceof HttpError) {
      return errorResponse(error.message, error.status, error.details)
    }
    console.error('firecrawl-proxy: erro inesperado', error)
    return errorResponse('Erro interno no proxy Firecrawl.', 500)
  }
})
