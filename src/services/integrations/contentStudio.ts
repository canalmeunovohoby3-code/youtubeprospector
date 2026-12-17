import type { Scene, Script } from '@/types/domain'
import { invokeEdgeFunction } from './edge'

export async function generateScript(input: {
  project_id: string
  idea_id?: string | null
  topic?: string
  language?: string
  duration_minutes?: number
}): Promise<{ script: Script; model: string }> {
  const body: Record<string, unknown> = {
    action: 'generate_script',
    project_id: input.project_id,
  }
  if (input.idea_id) body.idea_id = input.idea_id
  if (input.topic) body.topic = input.topic
  if (input.language) body.language = input.language
  if (typeof input.duration_minutes === 'number') body.duration_minutes = input.duration_minutes
  return invokeEdgeFunction<{ script: Script; model: string }>('content-studio', body)
}

export async function generatePublication(scriptId: string): Promise<{ script: Script; model: string }> {
  return invokeEdgeFunction<{ script: Script; model: string }>('content-studio', {
    action: 'generate_publication',
    script_id: scriptId,
  })
}

export async function generateStoryboard(
  scriptId: string,
): Promise<{ scenes: Scene[]; model: string; style_bible: string }> {
  return invokeEdgeFunction<{ scenes: Scene[]; model: string; style_bible: string }>(
    'content-studio',
    { action: 'generate_storyboard', script_id: scriptId },
  )
}

export async function reorderScenes(
  scriptId: string,
  sceneIds: string[],
): Promise<{ scenes: Scene[] }> {
  return invokeEdgeFunction<{ scenes: Scene[] }>('content-studio', {
    action: 'reorder_scenes',
    script_id: scriptId,
    scene_ids: sceneIds,
  })
}
