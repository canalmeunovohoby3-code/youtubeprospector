import type { Json } from '@/types/database'
import type { Channel, ContentIdea, IdeaWithChannel } from '@/types/domain'
import { requireSupabase, requireUserId } from './client'
import { recordOperation } from './logs'

export type IdeaInput = {
  title: string
  hook: string | null
  angle: string | null
  rationale: string | null
  channel_id: string | null
  status: ContentIdea['status']
  analysis?: Json | null
  is_favorite?: boolean
}

export type IdeaUpdateInput = Partial<{
  title: string
  hook: string | null
  angle: string | null
  rationale: string | null
  channel_id: string | null
  status: ContentIdea['status']
  is_favorite: boolean
  analysis: Json | null
}>

export async function listIdeas(): Promise<IdeaWithChannel[]> {
  const client = requireSupabase()
  const [ideasResult, channelsResult] = await Promise.all([
    client.from('content_ideas').select('*').order('created_at', { ascending: false }),
    client.from('channels').select('id, title').order('title', { ascending: true }),
  ])
  if (ideasResult.error) throw ideasResult.error
  if (channelsResult.error) throw channelsResult.error

  const channelById = new Map<string, Pick<Channel, 'id' | 'title'>>()
  for (const channel of channelsResult.data ?? []) {
    channelById.set(channel.id, channel)
  }

  return (ideasResult.data ?? []).map((idea) => ({
    ...idea,
    channel: idea.channel_id ? (channelById.get(idea.channel_id) ?? null) : null,
  }))
}

export async function createIdea(input: IdeaInput): Promise<ContentIdea> {
  const client = requireSupabase()
  const userId = await requireUserId()
  const { data, error } = await client
    .from('content_ideas')
    .insert({
      user_id: userId,
      title: input.title,
      hook: input.hook,
      angle: input.angle,
      rationale: input.rationale,
      channel_id: input.channel_id,
      status: input.status,
      source: 'manual',
      analysis: input.analysis ?? null,
      is_favorite: input.is_favorite ?? false,
    })
    .select('*')
    .single()
  if (error) throw error

  await recordOperation({
    action: 'idea.created',
    entity_type: 'content_idea',
    entity_id: data.id,
    detail: { title: data.title },
  })
  return data
}

export async function updateIdea(id: string, patch: IdeaUpdateInput): Promise<ContentIdea> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('content_ideas')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error

  await recordOperation({
    action: 'idea.updated',
    entity_type: 'content_idea',
    entity_id: id,
    detail: { title: data.title },
  })
  return data
}

export async function updateIdeaStatus(
  id: string,
  status: ContentIdea['status'],
): Promise<ContentIdea> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('content_ideas')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error

  await recordOperation({
    action: 'idea.status_changed',
    entity_type: 'content_idea',
    entity_id: id,
    detail: { status },
  })
  return data
}

export async function deleteIdea(id: string): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.from('content_ideas').delete().eq('id', id)
  if (error) throw error
  await recordOperation({
    action: 'idea.deleted',
    entity_type: 'content_idea',
    entity_id: id,
  })
}

export async function clearIdeas(): Promise<void> {
  const client = requireSupabase()
  const userId = await requireUserId()
  const { error } = await client.from('content_ideas').delete().eq('user_id', userId)
  if (error) throw error
  await recordOperation({
    action: 'idea.cleared',
    entity_type: 'content_idea',
    detail: { scope: 'user_all' },
  })
}
