import type { Json } from '@/types/database'
import type { Channel, ProjectWithChannel, Script, VideoProject } from '@/types/domain'
import { requireSupabase, requireUserId } from './client'
import { recordOperation } from './logs'

export type ProjectInput = {
  title: string
  channel_id: string | null
  format: VideoProject['format']
  content_type: string | null
  niche: string | null
  target_keyword: string | null
  status: VideoProject['status']
  planned_publish_at: string | null
  strategy?: Json | null
}

export async function listProjects(): Promise<ProjectWithChannel[]> {
  const client = requireSupabase()
  const [projectsResult, channelsResult, scriptsResult] = await Promise.all([
    client.from('video_projects').select('*').order('created_at', { ascending: false }),
    client.from('channels').select('id, title, is_owned'),
    client.from('scripts').select('project_id'),
  ])
  if (projectsResult.error) throw projectsResult.error
  if (channelsResult.error) throw channelsResult.error
  if (scriptsResult.error) throw scriptsResult.error

  const channelById = new Map<string, Pick<Channel, 'id' | 'title' | 'is_owned'>>()
  for (const channel of channelsResult.data ?? []) {
    channelById.set(channel.id, channel)
  }
  const scriptCountByProject = new Map<string, number>()
  for (const script of scriptsResult.data ?? []) {
    scriptCountByProject.set(script.project_id, (scriptCountByProject.get(script.project_id) ?? 0) + 1)
  }

  return (projectsResult.data ?? []).map((project) => ({
    ...project,
    channel: project.channel_id ? (channelById.get(project.channel_id) ?? null) : null,
    script_count: scriptCountByProject.get(project.id) ?? 0,
  }))
}

export async function createProject(input: ProjectInput): Promise<VideoProject> {
  const client = requireSupabase()
  const userId = await requireUserId()
  const { data, error } = await client
    .from('video_projects')
    .insert({
      user_id: userId,
      title: input.title,
      channel_id: input.channel_id,
      format: input.format,
      content_type: input.content_type,
      niche: input.niche,
      target_keyword: input.target_keyword,
      status: input.status,
      planned_publish_at: input.planned_publish_at,
      strategy: input.strategy ?? null,
    })
    .select('*')
    .single()
  if (error) throw error

  await recordOperation({
    action: 'project.created',
    entity_type: 'video_project',
    entity_id: data.id,
    detail: { title: data.title },
  })
  return data
}

export async function updateProject(id: string, input: ProjectInput): Promise<VideoProject> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('video_projects')
    .update({
      title: input.title,
      channel_id: input.channel_id,
      format: input.format,
      content_type: input.content_type,
      niche: input.niche,
      target_keyword: input.target_keyword,
      status: input.status,
      planned_publish_at: input.planned_publish_at,
      ...(input.strategy !== undefined ? { strategy: input.strategy } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error

  await recordOperation({
    action: 'project.updated',
    entity_type: 'video_project',
    entity_id: id,
    detail: { title: data.title },
  })
  return data
}

export async function deleteProject(id: string): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.from('video_projects').delete().eq('id', id)
  if (error) throw error
  await recordOperation({
    action: 'project.deleted',
    entity_type: 'video_project',
    entity_id: id,
  })
}

export async function clearProjects(): Promise<void> {
  const client = requireSupabase()
  const userId = await requireUserId()
  const { error } = await client.from('video_projects').delete().eq('user_id', userId)
  if (error) throw error
  await recordOperation({
    action: 'project.cleared',
    entity_type: 'video_project',
    detail: { scope: 'user_all', cascade: 'scripts_and_scenes' },
  })
}

export function projectToInput(project: ProjectWithChannel): ProjectInput {
  return {
    title: project.title,
    channel_id: project.channel_id,
    format: project.format,
    content_type: project.content_type,
    niche: project.niche,
    target_keyword: project.target_keyword,
    status: project.status,
    planned_publish_at: project.planned_publish_at,
    strategy: project.strategy,
  }
}

export type ScriptUpdateInput = Partial<{
  title: string | null
  hook: string | null
  body: string | null
  status: Script['status']
  outline: Json | null
  seo: Json | null
  estimated_duration_seconds: number | null
}>

export async function updateScript(id: string, patch: ScriptUpdateInput): Promise<Script> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('scripts')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return data
}
