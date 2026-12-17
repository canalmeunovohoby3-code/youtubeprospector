import type { IntegrationStatusResponse } from '@/types/domain'
import { invokeEdgeFunction } from './edge'

export async function fetchIntegrationStatus(): Promise<IntegrationStatusResponse> {
  return invokeEdgeFunction<IntegrationStatusResponse>('integration-status')
}
