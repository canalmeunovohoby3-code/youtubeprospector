import type { KeyTestResult } from '@/types/domain'
import { invokeEdgeFunction } from './edge'

export async function startYouTubeOAuth(returnTo: string): Promise<{ authUrl: string }> {
  return invokeEdgeFunction<{ authUrl: string }>('youtube-oauth', {
    action: 'start',
    returnTo,
  })
}

export async function testYouTubeAnalytics(): Promise<{ result: KeyTestResult }> {
  return invokeEdgeFunction<{ result: KeyTestResult }>('youtube-oauth', {
    action: 'test',
  })
}

export async function disconnectYouTubeAnalytics(): Promise<{ ok: true }> {
  return invokeEdgeFunction<{ ok: true }>('youtube-oauth', {
    action: 'disconnect',
  })
}
