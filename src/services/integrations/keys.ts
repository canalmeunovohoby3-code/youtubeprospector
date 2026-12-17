import type { KeySource, KeyTestResult } from '@/types/domain'
import { invokeEdgeFunction } from './edge'

export type YouTubeAnalyticsField = 'client_id' | 'client_secret' | 'refresh_token'

export type IntegrationKeyTarget =
  | { provider: 'deepseek' }
  | { provider: 'firecrawl'; index: number }
  | { provider: 'youtube_data' }
  | { provider: 'youtube_analytics'; field: YouTubeAnalyticsField }

function targetBody(target: IntegrationKeyTarget): Record<string, unknown> {
  const body: Record<string, unknown> = { provider: target.provider }
  if (target.provider === 'firecrawl') body.index = target.index
  if (target.provider === 'youtube_analytics') body.field = target.field
  return body
}

export async function saveIntegrationKey(
  target: IntegrationKeyTarget & { value: string },
): Promise<{ ok: true; configured: boolean; source: KeySource }> {
  return invokeEdgeFunction<{ ok: true; configured: boolean; source: KeySource }>(
    'integration-keys',
    { ...targetBody(target), action: 'save', value: target.value },
  )
}

export async function deleteIntegrationKey(
  target: IntegrationKeyTarget,
): Promise<{ ok: true; configured: boolean; source: KeySource }> {
  return invokeEdgeFunction<{ ok: true; configured: boolean; source: KeySource }>(
    'integration-keys',
    { ...targetBody(target), action: 'delete' },
  )
}

export async function testIntegrationKey(
  target: IntegrationKeyTarget & { value?: string },
): Promise<{ result: KeyTestResult; source: 'input' | 'vault' | 'env' | null }> {
  const body: Record<string, unknown> = { ...targetBody(target), action: 'test' }
  if (typeof target.value === 'string' && target.value.trim().length > 0) {
    body.value = target.value
  }
  return invokeEdgeFunction<{ result: KeyTestResult; source: 'input' | 'vault' | 'env' | null }>(
    'integration-keys',
    body,
  )
}
