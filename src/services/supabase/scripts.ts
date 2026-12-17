import type { Channel, Script, VideoProject } from '@/types/domain'
import { requireSupabase } from './client'

export type ScriptWithProject = Script & {
  project: Pick<VideoProject, 'id' | 'title' | 'status' | 'format'> | null
  channel_title: string | null
}

export async function listScripts(): Promise<ScriptWithProject[]> {
  const client = requireSupabase()
  const [scriptsResult, projectsResult, channelsResult] = await Promise.all([
    client.from('scripts').select('*').order('created_at', { ascending: false }),
    client.from('video_projects').select('id, title, status, format, channel_id'),
    client.from('channels').select('id, title'),
  ])
  if (scriptsResult.error) throw scriptsResult.error
  if (projectsResult.error) throw projectsResult.error

  const channelTitleById = new Map<string, string>()
  for (const channel of (channelsResult.data ?? []) as Pick<Channel, 'id' | 'title'>[]) {
    channelTitleById.set(channel.id, channel.title)
  }
  const projectById = new Map<
    string,
    Pick<VideoProject, 'id' | 'title' | 'status' | 'format'> & { channel_id: string | null }
  >()
  for (const project of projectsResult.data ?? []) {
    projectById.set(project.id, project)
  }

  return (scriptsResult.data ?? []).map((script) => {
    const project = projectById.get(script.project_id) ?? null
    const channelTitle = project?.channel_id
      ? (channelTitleById.get(project.channel_id) ?? null)
      : null
    return {
      ...script,
      project: project
        ? { id: project.id, title: project.title, status: project.status, format: project.format }
        : null,
      channel_title: channelTitle,
    }
  })
}
