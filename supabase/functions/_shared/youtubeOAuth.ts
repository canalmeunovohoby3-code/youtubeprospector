import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import { HttpError } from './http.ts'
import type { KeyTestResult } from './keyTest.ts'
import {
  YOUTUBE_OAUTH_CLIENT_ID_SECRET_NAME,
  YOUTUBE_OAUTH_CLIENT_SECRET_SECRET_NAME,
  YOUTUBE_OAUTH_REFRESH_TOKEN_SECRET_NAME,
  resolveIntegrationKey,
  setVaultSecret,
} from './secrets.ts'

export const YOUTUBE_ANALYTICS_SCOPE = 'https://www.googleapis.com/auth/yt-analytics.readonly'
export const YOUTUBE_READONLY_SCOPE = 'https://www.googleapis.com/auth/youtube.readonly'
export const YOUTUBE_OAUTH_SCOPES = [YOUTUBE_ANALYTICS_SCOPE, YOUTUBE_READONLY_SCOPE] as const

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke'
const YOUTUBE_DATA_API = 'https://www.googleapis.com/youtube/v3'
const YOUTUBE_ANALYTICS_API = 'https://youtubeanalytics.googleapis.com/v2'

const DEFAULT_DEV_ORIGINS = ['http://127.0.0.1:5173', 'http://localhost:5173']
const STATE_TTL_SECONDS = 600
const ACCESS_TOKEN_SKEW_MS = 60_000
const REQUEST_TIMEOUT_MS = 20_000

export class GoogleOAuthError extends Error {
  code: string
  status: number

  constructor(code: string, message: string, status = 400) {
    super(message)
    this.name = 'GoogleOAuthError'
    this.code = code
    this.status = status
  }
}

export type YouTubeOAuthConfig = {
  clientId: string
  clientSecret: string
}

export async function getYouTubeOAuthConfig(
  admin: SupabaseClient | null,
): Promise<YouTubeOAuthConfig> {
  const [clientId, clientSecret] = await Promise.all([
    resolveIntegrationKey(admin, YOUTUBE_OAUTH_CLIENT_ID_SECRET_NAME, 'YOUTUBE_OAUTH_CLIENT_ID'),
    resolveIntegrationKey(
      admin,
      YOUTUBE_OAUTH_CLIENT_SECRET_SECRET_NAME,
      'YOUTUBE_OAUTH_CLIENT_SECRET',
    ),
  ])
  if (!clientId || !clientSecret) {
    throw new HttpError(
      'Credenciais OAuth do Google não configuradas. Cadastre o OAuth Client ID e o Client Secret na seção YouTube Analytics API.',
      400,
    )
  }
  return { clientId: clientId.key, clientSecret: clientSecret.key }
}

export function getYouTubeOAuthRedirectUri(): string {
  const override = Deno.env.get('YOUTUBE_OAUTH_REDIRECT_URI')?.trim()
  if (override) return override.replace(/\/+$/, '')
  const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim()
  if (!supabaseUrl) {
    throw new HttpError('SUPABASE_URL indisponível no ambiente da função.', 500)
  }
  return `${supabaseUrl.replace(/\/+$/, '')}/functions/v1/youtube-oauth-callback`
}

export function normalizeOrigin(value: string | null | undefined): string | null {
  if (!value) return null
  try {
    const parsed = new URL(value)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    return parsed.origin
  } catch {
    return null
  }
}

export function getAllowedAppOrigins(): string[] {
  const envOrigin = normalizeOrigin(Deno.env.get('APP_ORIGIN'))
  return envOrigin ? [envOrigin] : DEFAULT_DEV_ORIGINS
}

export function resolveAllowedReturnOrigin(value: string | null | undefined): string | null {
  const origin = normalizeOrigin(value)
  if (!origin) return null
  return getAllowedAppOrigins().includes(origin) ? origin : null
}

export function getFallbackAppOrigin(): string {
  return getAllowedAppOrigins()[0]
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function base64UrlToBytes(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

function encodeString(value: string): string {
  return bytesToBase64Url(new TextEncoder().encode(value))
}

function decodeString(value: string): string {
  return new TextDecoder().decode(base64UrlToBytes(value))
}

async function getStateKey(usage: KeyUsage): Promise<CryptoKey> {
  const secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim()
  if (!secret) {
    throw new HttpError('Chave de assinatura de state indisponível no servidor.', 500)
  }
  const material = new TextEncoder().encode(`youtube-oauth-state:${secret}`)
  return crypto.subtle.importKey('raw', material, { name: 'HMAC', hash: 'SHA-256' }, false, [usage])
}

export type OAuthStatePayload = {
  v: 1
  uid: string
  exp: number
  nonce: string
  ret: string
}

function randomNonce(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function createOAuthState(userId: string, returnOrigin: string): Promise<string> {
  const payload: OAuthStatePayload = {
    v: 1,
    uid: userId,
    exp: Math.floor(Date.now() / 1000) + STATE_TTL_SECONDS,
    nonce: randomNonce(),
    ret: returnOrigin,
  }
  const body = encodeString(JSON.stringify(payload))
  const key = await getStateKey('sign')
  const signature = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)),
  )
  return `${body}.${bytesToBase64Url(signature)}`
}

export async function verifyOAuthState(state: string): Promise<OAuthStatePayload> {
  const parts = state.split('.')
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new HttpError('State OAuth inválido.', 400)
  }
  try {
    const key = await getStateKey('verify')
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      base64UrlToBytes(parts[1]),
      new TextEncoder().encode(parts[0]),
    )
    if (!valid) throw new HttpError('State OAuth inválido.', 400)

    const payload = JSON.parse(decodeString(parts[0])) as Partial<OAuthStatePayload>
    if (
      payload.v !== 1 ||
      typeof payload.uid !== 'string' ||
      !payload.uid ||
      typeof payload.exp !== 'number' ||
      typeof payload.nonce !== 'string' ||
      !payload.nonce ||
      typeof payload.ret !== 'string'
    ) {
      throw new HttpError('State OAuth inválido.', 400)
    }
    if (payload.exp <= Math.floor(Date.now() / 1000)) {
      throw new HttpError('State OAuth expirado. Inicie a conexão novamente.', 400)
    }
    const ret = resolveAllowedReturnOrigin(payload.ret)
    if (!ret) throw new HttpError('Origem de retorno não permitida.', 400)
    return { v: 1, uid: payload.uid, exp: payload.exp, nonce: payload.nonce, ret }
  } catch (error) {
    if (error instanceof HttpError && error.message.includes('expirado')) throw error
    throw new HttpError('State OAuth inválido.', 400)
  }
}

export function buildYouTubeAuthUrl(params: {
  clientId: string
  redirectUri: string
  state: string
}): string {
  const search = new URLSearchParams({
    client_id: params.clientId,
    redirect_uri: params.redirectUri,
    response_type: 'code',
    scope: YOUTUBE_OAUTH_SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state: params.state,
  })
  return `${GOOGLE_AUTH_URL}?${search.toString()}`
}

type GoogleTokenResponse = {
  access_token?: string
  refresh_token?: string
  expires_in?: number | string
  scope?: string
  token_type?: string
  error?: string
  error_description?: string
}

async function requestGoogleToken(body: URLSearchParams): Promise<GoogleTokenResponse> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const response = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: body.toString(),
      signal: controller.signal,
    })
    let payload: GoogleTokenResponse | null = null
    try {
      payload = (await response.json()) as GoogleTokenResponse
    } catch {
      payload = null
    }
    if (!response.ok || !payload || payload.error) {
      const code = payload?.error || `http_${response.status}`
      throw new GoogleOAuthError(
        code,
        `Google token endpoint recusou a requisição (${code}).`,
        response.status,
      )
    }
    return payload
  } catch (error) {
    if (error instanceof GoogleOAuthError) throw error
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new HttpError('Tempo limite excedido ao conectar ao endpoint de tokens do Google.', 504)
    }
    throw new HttpError('Falha de rede ao conectar ao endpoint de tokens do Google.', 503)
  } finally {
    clearTimeout(timeout)
  }
}

export type ExchangedTokens = {
  accessToken: string
  refreshToken: string | null
  expiresIn: number
  scope: string
}

export async function exchangeAuthorizationCode(params: {
  code: string
  redirectUri: string
  clientId: string
  clientSecret: string
}): Promise<ExchangedTokens> {
  const payload = await requestGoogleToken(
    new URLSearchParams({
      code: params.code,
      client_id: params.clientId,
      client_secret: params.clientSecret,
      redirect_uri: params.redirectUri,
      grant_type: 'authorization_code',
    }),
  )
  if (!payload.access_token) {
    throw new GoogleOAuthError('missing_access_token', 'O Google não retornou um access token.')
  }
  return {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token ?? null,
    expiresIn: Number.isFinite(Number(payload.expires_in)) ? Number(payload.expires_in) : 3600,
    scope: payload.scope ?? '',
  }
}

export type RefreshedTokens = {
  accessToken: string
  refreshToken: string | null
  expiresIn: number
}

export async function refreshYouTubeAccessToken(params: {
  refreshToken: string
  clientId: string
  clientSecret: string
}): Promise<RefreshedTokens> {
  const payload = await requestGoogleToken(
    new URLSearchParams({
      refresh_token: params.refreshToken,
      client_id: params.clientId,
      client_secret: params.clientSecret,
      grant_type: 'refresh_token',
    }),
  )
  if (!payload.access_token) {
    throw new GoogleOAuthError('missing_access_token', 'O Google não retornou um access token.')
  }
  return {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token ?? null,
    expiresIn: Number.isFinite(Number(payload.expires_in)) ? Number(payload.expires_in) : 3600,
  }
}

export async function revokeGoogleToken(token: string): Promise<void> {
  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 10_000)
    try {
      await fetch(GOOGLE_REVOKE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token }).toString(),
        signal: controller.signal,
      })
    } finally {
      clearTimeout(timeout)
    }
  } catch {
    // Revogação remota é melhor esforço; o token local é removido de qualquer forma.
  }
}

type CachedAccessToken = {
  accessToken: string
  expiresAt: number
}

const accessTokenCache = new Map<string, CachedAccessToken>()

export function clearYouTubeAccessTokenCache(userId?: string): void {
  if (userId) accessTokenCache.delete(userId)
  else accessTokenCache.clear()
}

/**
 * Retorna um access token válido. Renova automaticamente via refresh token
 * armazenado no Vault quando o token em cache expirou (ou quando forçado).
 */
export async function getYouTubeAccessToken(
  admin: SupabaseClient,
  userId: string,
  options?: { forceRefresh?: boolean },
): Promise<string> {
  if (!options?.forceRefresh) {
    const cached = accessTokenCache.get(userId)
    if (cached && cached.expiresAt - ACCESS_TOKEN_SKEW_MS > Date.now()) {
      return cached.accessToken
    }
  }

  const config = await getYouTubeOAuthConfig(admin)
  const resolvedRefresh = await resolveIntegrationKey(
    admin,
    YOUTUBE_OAUTH_REFRESH_TOKEN_SECRET_NAME,
    'YOUTUBE_OAUTH_REFRESH_TOKEN',
  )
  if (!resolvedRefresh) {
    throw new HttpError(
      'Canal do YouTube não conectado. Use "Conectar meu canal do YouTube" para autorizar.',
      409,
    )
  }

  const refreshed = await refreshYouTubeAccessToken({
    refreshToken: resolvedRefresh.key,
    clientId: config.clientId,
    clientSecret: config.clientSecret,
  })

  if (refreshed.refreshToken && refreshed.refreshToken !== resolvedRefresh.key) {
    try {
      await setVaultSecret(admin, YOUTUBE_OAUTH_REFRESH_TOKEN_SECRET_NAME, refreshed.refreshToken)
    } catch (error) {
      console.error(
        'Falha ao atualizar refresh token rotacionado no Vault:',
        error instanceof Error ? error.message : 'erro desconhecido',
      )
    }
  }

  accessTokenCache.set(userId, {
    accessToken: refreshed.accessToken,
    expiresAt: Date.now() + refreshed.expiresIn * 1000,
  })
  return refreshed.accessToken
}

export type YouTubeChannelInfo = {
  id: string
  title: string
  handle: string | null
  url: string
  description: string | null
  thumbnailUrl: string | null
}

export async function fetchAuthorizedYouTubeChannel(
  accessToken: string,
): Promise<YouTubeChannelInfo | null> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const response = await fetch(
      `${YOUTUBE_DATA_API}/channels?part=snippet&mine=true`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
        signal: controller.signal,
      },
    )
    let payload: Record<string, unknown> | null = null
    try {
      payload = (await response.json()) as Record<string, unknown>
    } catch {
      payload = null
    }
    if (!response.ok) {
      const message = (payload as { error?: { message?: string } } | null)?.error?.message
      throw new HttpError(
        message ? `YouTube Data API: ${String(message).slice(0, 200)}` : `YouTube Data API HTTP ${response.status}.`,
        response.status,
      )
    }
    const items = Array.isArray(payload?.items) ? (payload.items as Array<Record<string, unknown>>) : []
    const first = items[0]
    if (!first || typeof first.id !== 'string') return null
    const snippet = (first.snippet ?? {}) as Record<string, unknown>
    const title =
      typeof snippet.title === 'string' && snippet.title.trim() ? snippet.title.trim() : first.id
    const rawCustomUrl =
      typeof snippet.customUrl === 'string' && snippet.customUrl.trim()
        ? snippet.customUrl.trim()
        : null
    const handle = rawCustomUrl
      ? rawCustomUrl.startsWith('@')
        ? rawCustomUrl
        : `@${rawCustomUrl}`
      : null
    const url = handle
      ? `https://www.youtube.com/${handle}`
      : `https://www.youtube.com/channel/${first.id}`
    const description =
      typeof snippet.description === 'string' && snippet.description.trim()
        ? snippet.description.trim()
        : null
    const thumbnails = (snippet.thumbnails ?? {}) as Record<string, { url?: unknown } | undefined>
    const thumbUrl = thumbnails.high?.url ?? thumbnails.medium?.url ?? thumbnails.default?.url
    return {
      id: first.id,
      title,
      handle,
      url,
      description,
      thumbnailUrl: typeof thumbUrl === 'string' ? thumbUrl : null,
    }
  } catch (error) {
    if (error instanceof HttpError) throw error
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new HttpError('Tempo limite excedido ao consultar o canal no YouTube.', 504)
    }
    throw new HttpError('Falha de rede ao consultar o canal no YouTube.', 503)
  } finally {
    clearTimeout(timeout)
  }
}

export type ChannelImportResult = 'created' | 'updated'

async function ensureDefaultChannelSettings(
  admin: SupabaseClient,
  channelId: string,
  userId: string,
): Promise<void> {
  const { data: existing, error } = await admin
    .from('channel_settings')
    .select('channel_id')
    .eq('channel_id', channelId)
    .maybeSingle()
  if (error) {
    throw new HttpError('Não foi possível verificar as configurações do canal.', 500)
  }
  if (existing) return
  const { error: insertError } = await admin.from('channel_settings').upsert(
    {
      channel_id: channelId,
      user_id: userId,
      language: 'pt-BR',
    },
    { onConflict: 'channel_id', ignoreDuplicates: true },
  )
  if (insertError) {
    throw new HttpError('Não foi possível criar as configurações do canal.', 500)
  }
}

/**
 * Cria ou atualiza o canal próprio a partir dos dados reais retornados pela
 * YouTube Data API. Campos estratégicos opcionais (nicho, público, tom, etc.)
 * não são exigidos nem sobrescritos em canais já existentes.
 */
export async function upsertOwnedChannelFromYouTube(
  admin: SupabaseClient,
  userId: string,
  channel: YouTubeChannelInfo,
): Promise<ChannelImportResult> {
  const now = new Date().toISOString()
  const channelFields = {
    youtube_channel_id: channel.id,
    title: channel.title,
    handle: channel.handle,
    url: channel.url,
    description: channel.description,
    thumbnail_url: channel.thumbnailUrl,
    is_owned: true,
    updated_at: now,
  }

  async function findExisting(
    column: 'youtube_channel_id' | 'handle',
    value: string,
  ): Promise<{ id: string } | null> {
    const { data, error } = await admin
      .from('channels')
      .select('id')
      .eq('user_id', userId)
      .eq(column, value)
      .maybeSingle()
    if (error) {
      throw new HttpError('Não foi possível verificar se o canal já está cadastrado.', 500)
    }
    return (data as { id: string } | null) ?? null
  }

  async function updateExisting(existingId: string): Promise<ChannelImportResult> {
    const { error } = await admin
      .from('channels')
      .update(channelFields)
      .eq('id', existingId)
      .eq('user_id', userId)
    if (error) {
      throw new HttpError('Não foi possível atualizar o canal importado do YouTube.', 500)
    }
    await ensureDefaultChannelSettings(admin, existingId, userId)
    return 'updated'
  }

  let existing = await findExisting('youtube_channel_id', channel.id)
  if (!existing && channel.handle) {
    existing = await findExisting('handle', channel.handle)
  }
  if (existing) return updateExisting(existing.id)

  const { data: inserted, error: insertError } = await admin
    .from('channels')
    .insert({
      user_id: userId,
      ...channelFields,
      created_at: now,
    })
    .select('id')
    .single()
  if (insertError) {
    if ((insertError as { code?: string }).code === '23505') {
      const race = await findExisting('youtube_channel_id', channel.id)
      if (race) return updateExisting(race.id)
    }
    throw new HttpError('Não foi possível cadastrar automaticamente o canal do YouTube.', 500)
  }
  const insertedId = (inserted as { id?: string } | null)?.id
  if (!insertedId) {
    throw new HttpError('Não foi possível cadastrar automaticamente o canal do YouTube.', 500)
  }
  await ensureDefaultChannelSettings(admin, insertedId, userId)
  return 'created'
}

export type AnalyticsReportSummary = {
  startDate: string
  endDate: string
  views: number
  estimatedMinutesWatched: number
  rowCount: number
}

function formatUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function getDefaultAnalyticsDateRange(): { startDate: string; endDate: string } {
  const end = new Date()
  end.setUTCDate(end.getUTCDate() - 1)
  const start = new Date(end)
  start.setUTCDate(start.getUTCDate() - 27)
  return { startDate: formatUtcDate(start), endDate: formatUtcDate(end) }
}

export async function queryYouTubeAnalyticsReport(
  accessToken: string,
  range?: { startDate: string; endDate: string },
): Promise<AnalyticsReportSummary> {
  const { startDate, endDate } = range ?? getDefaultAnalyticsDateRange()
  const params = new URLSearchParams({
    ids: 'channel==MINE',
    startDate,
    endDate,
    metrics: 'views,estimatedMinutesWatched',
  })
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const response = await fetch(`${YOUTUBE_ANALYTICS_API}/reports?${params.toString()}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      signal: controller.signal,
    })
    let payload: Record<string, unknown> | null = null
    try {
      payload = (await response.json()) as Record<string, unknown>
    } catch {
      payload = null
    }
    if (!response.ok) {
      const error = (payload as {
        error?: { message?: string; errors?: Array<{ reason?: string }> }
      } | null)?.error
      const reasons = (error?.errors ?? [])
        .map((item) => item?.reason ?? '')
        .filter(Boolean)
        .join(',')
        .toLowerCase()
      const message =
        typeof error?.message === 'string' && error.message.trim()
          ? error.message.trim().slice(0, 220)
          : ''
      throw new HttpError(
        message || `YouTube Analytics API respondeu HTTP ${response.status}.`,
        response.status,
        { googleReasons: reasons, httpStatus: response.status },
      )
    }

    const columnHeaders = Array.isArray(payload?.columnHeaders)
      ? (payload.columnHeaders as Array<{ name?: string }>)
      : []
    const viewsIndex = columnHeaders.findIndex((header) => header?.name === 'views')
    const minutesIndex = columnHeaders.findIndex(
      (header) => header?.name === 'estimatedMinutesWatched',
    )
    const rows = Array.isArray(payload?.rows) ? (payload.rows as unknown[][]) : []
    const totals = rows.reduce(
      (accumulator, row) => ({
        views:
          accumulator.views +
          (viewsIndex >= 0 && typeof row?.[viewsIndex] === 'number' ? Number(row[viewsIndex]) : 0),
        minutes:
          accumulator.minutes +
          (minutesIndex >= 0 && typeof row?.[minutesIndex] === 'number'
            ? Number(row[minutesIndex])
            : 0),
      }),
      { views: 0, minutes: 0 },
    )

    return {
      startDate,
      endDate,
      views: totals.views,
      estimatedMinutesWatched: totals.minutes,
      rowCount: rows.length,
    }
  } catch (error) {
    if (error instanceof HttpError) throw error
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new HttpError('Tempo limite excedido ao consultar a YouTube Analytics API.', 504)
    }
    throw new HttpError('Falha de rede ao consultar a YouTube Analytics API.', 503)
  } finally {
    clearTimeout(timeout)
  }
}

/**
 * Testa a conexão completa: renova o access token (se necessário), consulta
 * um relatório mínimo (últimos 28 dias) e tenta identificar o canal autorizado.
 * Em caso de 401, renova o token à força e tenta uma vez novamente.
 */
export async function runYouTubeAnalyticsCheck(
  admin: SupabaseClient,
  userId: string,
): Promise<KeyTestResult> {
  try {
    let accessToken = await getYouTubeAccessToken(admin, userId)
    let summary: AnalyticsReportSummary
    try {
      summary = await queryYouTubeAnalyticsReport(accessToken)
    } catch (error) {
      if (error instanceof HttpError && error.status === 401) {
        accessToken = await getYouTubeAccessToken(admin, userId, { forceRefresh: true })
        summary = await queryYouTubeAnalyticsReport(accessToken)
      } else {
        throw error
      }
    }

    let channel: YouTubeChannelInfo | null = null
    try {
      channel = await fetchAuthorizedYouTubeChannel(accessToken)
    } catch {
      channel = null
    }

    return {
      status: 'ok',
      message: `Consulta à YouTube Analytics API realizada com sucesso (${summary.startDate} a ${summary.endDate}).`,
      httpStatus: 200,
      details: {
        ...summary,
        channel,
      },
    }
  } catch (error) {
    if (error instanceof GoogleOAuthError) {
      if (error.code === 'invalid_grant') {
        return {
          status: 'invalid',
          message: 'A autorização do Google expirou ou foi revogada. Conecte o canal novamente.',
        }
      }
      return {
        status: 'configuration_error',
        message: 'Não foi possível renovar o access token do Google. Reconecte o canal.',
      }
    }
    if (error instanceof HttpError) {
      if (error.status === 409) {
        return { status: 'not_configured', message: error.message }
      }
      if (error.status === 401) {
        return {
          status: 'invalid',
          message: 'A autorização do Google expirou ou foi revogada. Conecte o canal novamente.',
          httpStatus: 401,
        }
      }
      if (error.status === 403) {
        const reasons = String(error.details?.googleReasons ?? '').toLowerCase()
        if (
          reasons.includes('quotaexceeded') ||
          reasons.includes('dailylimitexceeded') ||
          reasons.includes('ratelimitexceeded')
        ) {
          return {
            status: 'rate_limited',
            message: 'Cota da YouTube Analytics API excedida. Tente novamente mais tarde.',
            httpStatus: 403,
          }
        }
        return {
          status: 'configuration_error',
          message: error.message
            ? `YouTube Analytics API recusou a requisição (403): ${error.message}`
            : 'YouTube Analytics API recusou a requisição (403). Verifique se a API está habilitada no projeto Google Cloud e se o escopo foi autorizado.',
          httpStatus: 403,
        }
      }
      if (error.status >= 500) {
        return {
          status: 'unavailable',
          message: error.message || 'YouTube Analytics API indisponível no momento.',
          httpStatus: error.status,
        }
      }
      return {
        status: 'configuration_error',
        message: error.message,
        httpStatus: error.status,
      }
    }
    return {
      status: 'unavailable',
      message: 'Falha de rede ao consultar a YouTube Analytics API.',
    }
  }
}

export type YouTubeConnectionMetadata = {
  connected: boolean
  channelId: string | null
  channelTitle: string | null
  channelThumbnailUrl: string | null
  connectedAt: string | null
  lastCheckedAt: string | null
  lastCheckOk: boolean | null
  lastCheckMessage: string | null
}

function toText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}

function toBoolean(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null
}

export function parseConnectionSettings(
  settings: unknown,
  hasRefreshToken: boolean,
): YouTubeConnectionMetadata {
  const data =
    settings && typeof settings === 'object' && !Array.isArray(settings)
      ? (settings as Record<string, unknown>)
      : {}
  return {
    connected: Boolean(data.connected) && hasRefreshToken,
    channelId: toText(data.channel_id),
    channelTitle: toText(data.channel_title),
    channelThumbnailUrl: toText(data.channel_thumbnail_url),
    connectedAt: toText(data.connected_at),
    lastCheckedAt: toText(data.last_checked_at),
    lastCheckOk: toBoolean(data.last_check_ok),
    lastCheckMessage: toText(data.last_check_message),
  }
}

export async function saveYouTubeConnectionMetadata(
  admin: SupabaseClient,
  userId: string,
  data: { channel: YouTubeChannelInfo | null; check: KeyTestResult },
): Promise<void> {
  const now = new Date().toISOString()
  const settings = {
    connected: true,
    channel_id: data.channel?.id ?? null,
    channel_title: data.channel?.title ?? null,
    channel_thumbnail_url: data.channel?.thumbnailUrl ?? null,
    connected_at: now,
    last_checked_at: now,
    last_check_ok: data.check.status === 'ok',
    last_check_message: data.check.message.slice(0, 300),
  }
  const { error } = await admin.from('integration_configs').upsert(
    {
      user_id: userId,
      provider: 'youtube_analytics',
      is_enabled: true,
      settings,
      updated_at: now,
    },
    { onConflict: 'user_id,provider' },
  )
  if (error) {
    throw new HttpError('Não foi possível salvar os metadados da conexão do YouTube.', 500)
  }
}

export async function updateYouTubeCheckMetadata(
  admin: SupabaseClient,
  userId: string,
  result: KeyTestResult,
): Promise<void> {
  try {
    const { data } = await admin
      .from('integration_configs')
      .select('settings')
      .eq('user_id', userId)
      .eq('provider', 'youtube_analytics')
      .maybeSingle()
    const current =
      data?.settings && typeof data.settings === 'object' && !Array.isArray(data.settings)
        ? (data.settings as Record<string, unknown>)
        : null
    if (!current || !current.connected) return

    const details = (result.details ?? {}) as Record<string, unknown>
    const channel = details.channel as
      | { id?: unknown; title?: unknown; thumbnailUrl?: unknown }
      | undefined
    const next: Record<string, unknown> = {
      ...current,
      last_checked_at: new Date().toISOString(),
      last_check_ok: result.status === 'ok',
      last_check_message: result.message.slice(0, 300),
    }
    if (channel && typeof channel.id === 'string') {
      next.channel_id = channel.id
      next.channel_title = typeof channel.title === 'string' ? channel.title : current.channel_title
      next.channel_thumbnail_url =
        typeof channel.thumbnailUrl === 'string'
          ? channel.thumbnailUrl
          : current.channel_thumbnail_url
    }
    await admin
      .from('integration_configs')
      .update({ settings: next, updated_at: new Date().toISOString() })
      .eq('user_id', userId)
      .eq('provider', 'youtube_analytics')
  } catch (error) {
    console.error(
      'Falha ao atualizar metadados de verificação do YouTube:',
      error instanceof Error ? error.message : 'erro desconhecido',
    )
  }
}

export async function clearYouTubeConnectionMetadata(
  admin: SupabaseClient,
  userId: string,
): Promise<void> {
  const { data } = await admin
    .from('integration_configs')
    .select('settings')
    .eq('user_id', userId)
    .eq('provider', 'youtube_analytics')
    .maybeSingle()
  if (!data) return
  const current =
    data.settings && typeof data.settings === 'object' && !Array.isArray(data.settings)
      ? (data.settings as Record<string, unknown>)
      : {}
  const next = {
    ...current,
    connected: false,
    channel_id: null,
    channel_title: null,
    channel_thumbnail_url: null,
    connected_at: null,
    last_checked_at: null,
    last_check_ok: null,
    last_check_message: null,
  }
  await admin
    .from('integration_configs')
    .update({ settings: next, updated_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('provider', 'youtube_analytics')
}
