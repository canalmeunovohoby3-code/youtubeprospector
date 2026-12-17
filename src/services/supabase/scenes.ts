import type { Scene } from '@/types/domain'
import { requireSupabase } from './client'

export type SceneWithContext = Scene & {
  script_title: string | null
  script_version: number | null
  project_title: string | null
}

export async function listScenesWithContext(): Promise<SceneWithContext[]> {
  const client = requireSupabase()
  const [scenesResult, scriptsResult, projectsResult] = await Promise.all([
    client
      .from('scenes')
      .select('*')
      .order('script_id', { ascending: true })
      .order('position', { ascending: true }),
    client.from('scripts').select('id, title, version, project_id'),
    client.from('video_projects').select('id, title'),
  ])
  if (scenesResult.error) throw scenesResult.error
  if (scriptsResult.error) throw scriptsResult.error
  if (projectsResult.error) throw projectsResult.error

  const scriptById = new Map(
    (scriptsResult.data ?? []).map((script) => [script.id, script] as const),
  )
  const projectById = new Map(
    (projectsResult.data ?? []).map((project) => [project.id, project] as const),
  )

  return (scenesResult.data ?? []).map((scene) => {
    const script = scriptById.get(scene.script_id) ?? null
    const project = script ? (projectById.get(script.project_id) ?? null) : null
    return {
      ...scene,
      script_title: script?.title ?? null,
      script_version: script?.version ?? null,
      project_title: project?.title ?? null,
    }
  })
}
