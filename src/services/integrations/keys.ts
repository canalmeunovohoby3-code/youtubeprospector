import type { KeySource, KeyTestResult } from '@/types/domain'
import { invokeEdgeFunction } from './edge'

export type IntegrationKeyTarget = {
  provider: 'deepseek' | 'firecrawl'
  index?: number
}

export async function saveIntegrationKey(
  target: IntegrationKeyTarget & { value: string },
): Promise<{ ok: true; configured: boolean; source: KeySource }> {
  const body: Record<string, unknown> = {
    action: 'save',
    provider: target.provider,
    value: target.value,
  }
  if (target.provider === 'firecrawl') body.index = target.index
  return invokeEdgeFunction<{ ok: true; configured: boolean; source: KeySource }>(
    'integration-keys',
    body,
  )
}

export async function deleteIntegrationKey(
  target: IntegrationKeyTarget,
): Promise<{ ok: true; configured: boolean; source: KeySource }> {
  const body: Record<string, unknown> = {
    action: 'delete',
    provider: target.provider,
  }
  if (target.provider === 'firecrawl') body.index = target.index
  return invokeEdgeFunction<{ ok: true; configured: boolean; source: KeySource }>(
    'integration-keys',
    body,
  )
}

export async function testIntegrationKey(
  target: IntegrationKeyTarget & { value?: string },
): Promise<{ result: KeyTestResult; source: 'input' | 'vault' | 'env' | null }> {
  const body: Record<string, unknown> = {
    action: 'test',
    provider: target.provider,
  }
  if (target.provider === 'firecrawl') body.index = target.index
  if (typeof target.value === 'string' && target.value.trim().length > 0) {
    body.value = target.value
  }
  return invokeEdgeFunction<{ result: KeyTestResult; source: 'input' | 'vault' | 'env' | null }>(
    'integration-keys',
    body,
  )
}
