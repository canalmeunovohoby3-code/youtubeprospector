import type { Script, VideoProject } from '@/types/domain'
import { requireSupabase } from './client'

export type ScriptWithProject = Script & {
  project: Pick<VideoProject, 'id' | 'title' | 'status' | 'format'> | null
}

export async function listScripts(): Promise<ScriptWithProject[]> {
  const client = requireSupabase()
  const [scriptsResult, projectsResult] = await Promise.all([
    client.from('scripts').select('*').order('created_at', { ascending: false }),
    client.from('video_projects').select('id, title, status, format'),
  ])
  if (scriptsResult.error) throw scriptsResult.error
  if (projectsResult.error) throw projectsResult.error

  const projectById = new Map<
    string,
    Pick<VideoProject, 'id' | 'title' | 'status' | 'format'>
  >()
  for (const project of projectsResult.data ?? []) {
    projectById.set(project.id, project)
  }

  return (scriptsResult.data ?? []).map((script) => ({
    ...script,
    project: projectById.get(script.project_id) ?? null,
  }))
}
