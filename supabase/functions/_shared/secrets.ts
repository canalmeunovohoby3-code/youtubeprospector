import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import { HttpError, sanitizeErrorMessage } from './http.ts'

export const DEEPSEEK_SECRET_NAME = 'deepseek_api_key'
export const FIRECRAWL_TOTAL_KEYS = 6
export const YOUTUBE_API_SECRET_NAME = 'youtube_api_key'
export const YOUTUBE_OAUTH_CLIENT_ID_SECRET_NAME = 'youtube_oauth_client_id'
export const YOUTUBE_OAUTH_CLIENT_SECRET_SECRET_NAME = 'youtube_oauth_client_secret'
export const YOUTUBE_OAUTH_REFRESH_TOKEN_SECRET_NAME = 'youtube_oauth_refresh_token'

export type KeySource = 'vault' | 'env'

export function firecrawlSecretName(index: number): string {
  return `firecrawl_api_key_${index}`
}

export function firecrawlEnvName(index: number): string {
  return `FIRECRAWL_API_KEY_${index}`
}

export const ALL_SECRET_NAMES: string[] = [
  DEEPSEEK_SECRET_NAME,
  ...Array.from({ length: FIRECRAWL_TOTAL_KEYS }, (_, position) => firecrawlSecretName(position + 1)),
  YOUTUBE_API_SECRET_NAME,
  YOUTUBE_OAUTH_CLIENT_ID_SECRET_NAME,
  YOUTUBE_OAUTH_CLIENT_SECRET_SECRET_NAME,
  YOUTUBE_OAUTH_REFRESH_TOKEN_SECRET_NAME,
]

function assertAllowedSecretName(name: string): void {
  if (!ALL_SECRET_NAMES.includes(name)) {
    throw new HttpError('Identificador de chave inválido.', 400)
  }
}

/**
 * Cliente com service_role para acessar as funções restritas do Vault.
 * Retorna null quando o ambiente não disponibiliza a chave (ex.: execução local).
 */
export function getAdminClientOrNull(): SupabaseClient | null {
  const url = Deno.env.get('SUPABASE_URL')?.trim()
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim()
  if (!url || !serviceRoleKey) return null
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export function requireAdminClient(): SupabaseClient {
  const client = getAdminClientOrNull()
  if (!client) {
    throw new HttpError(
      'Armazenamento seguro indisponível: SUPABASE_SERVICE_ROLE_KEY não está disponível no ambiente da função.',
      500,
    )
  }
  return client
}

function mapVaultError(error: unknown): HttpError {
  if (error instanceof HttpError) return error
  const message = sanitizeErrorMessage(error)
  const lower = message.toLowerCase()
  if (message.includes('invalid_secret_value')) {
    return new HttpError(
      'Valor de chave inválido. Informe apenas a chave, sem espaços ou quebras de linha.',
      400,
    )
  }
  if (message.includes('invalid_secret_name')) {
    return new HttpError('Identificador de chave inválido.', 400)
  }
  if (
    lower.includes('pgrst202') ||
    lower.includes('could not find the function') ||
    lower.includes('schema cache')
  ) {
    return new HttpError(
      'Armazenamento seguro de chaves não instalado. Aplique a migração 20261217000002_integration_secrets.sql no Supabase.',
      503,
    )
  }
  console.error('Falha no Supabase Vault:', message)
  return new HttpError('Não foi possível acessar o Supabase Vault no servidor.', 500)
}

export async function getVaultSecret(
  admin: SupabaseClient | null,
  name: string,
): Promise<string | null> {
  if (!admin) return null
  assertAllowedSecretName(name)
  const { data, error } = await admin.rpc('integration_secret_get', { p_name: name })
  if (error) throw error
  return typeof data === 'string' && data.trim().length > 0 ? data.trim() : null
}

export async function setVaultSecret(
  admin: SupabaseClient,
  name: string,
  value: string,
): Promise<void> {
  assertAllowedSecretName(name)
  const { error } = await admin.rpc('integration_secret_set', {
    p_name: name,
    p_value: value,
  })
  if (error) throw mapVaultError(error)
}

export async function deleteVaultSecret(admin: SupabaseClient, name: string): Promise<void> {
  assertAllowedSecretName(name)
  const { error } = await admin.rpc('integration_secret_delete', { p_name: name })
  if (error) throw mapVaultError(error)
}

export type VaultStatus = {
  available: boolean
  configured: Record<string, boolean>
}

export async function getVaultStatus(admin: SupabaseClient | null): Promise<VaultStatus> {
  if (!admin) return { available: false, configured: {} }
  try {
    const { data, error } = await admin.rpc('integration_secret_status')
    if (error) throw error
    const configured: Record<string, boolean> = {}
    for (const name of ALL_SECRET_NAMES) configured[name] = false
    const rows = (data ?? []) as Array<{ key_name?: string; configured?: boolean }>
    for (const row of rows) {
      if (row.key_name && ALL_SECRET_NAMES.includes(row.key_name)) {
        configured[row.key_name] = Boolean(row.configured)
      }
    }
    return { available: true, configured }
  } catch (error) {
    console.error('Vault indisponível:', sanitizeErrorMessage(error))
    return { available: false, configured: {} }
  }
}

export type ResolvedKey = {
  key: string
  source: KeySource
}

/**
 * Resolve uma chave de integração: primeiro tenta o Vault (inserida pela
 * interface), depois a variável de ambiente (Supabase Secrets).
 */
export async function resolveIntegrationKey(
  admin: SupabaseClient | null,
  secretName: string,
  envName: string,
): Promise<ResolvedKey | null> {
  try {
    const stored = await getVaultSecret(admin, secretName)
    if (stored) return { key: stored, source: 'vault' }
  } catch (error) {
    console.error(`Falha ao ler segredo "${secretName}" do Vault:`, sanitizeErrorMessage(error))
  }
  const envValue = Deno.env.get(envName)?.trim()
  if (envValue) return { key: envValue, source: 'env' }
  return null
}
