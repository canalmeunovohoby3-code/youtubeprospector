import type { Channel, ChannelSettings, ChannelWithSettings } from '@/types/domain'
import { requireSupabase, requireUserId } from './client'
import { recordOperation } from './logs'

export type ChannelSettingsInput = {
  target_audience: string | null
  content_pillars: string[]
  language: string
  tone: string | null
  target_duration_minutes: number | null
  monetization_goal: string | null
  notes: string | null
}

export type ChannelInput = {
  title: string
  youtube_channel_id: string | null
  handle: string | null
  url: string | null
  description: string | null
  niche: string | null
  is_owned: boolean
  settings: ChannelSettingsInput
}

export type ChannelLite = Pick<Channel, 'id' | 'title' | 'is_owned'>

export const defaultChannelSettings: ChannelSettingsInput = {
  target_audience: null,
  content_pillars: [],
  language: 'pt-BR',
  tone: null,
  target_duration_minutes: null,
  monetization_goal: null,
  notes: null,
}

export async function listChannels(): Promise<ChannelWithSettings[]> {
  const client = requireSupabase()
  const [channelsResult, settingsResult, profilesResult] = await Promise.all([
    client.from('channels').select('*').order('created_at', { ascending: false }),
    client.from('channel_settings').select('*'),
    client
      .from('research_runs')
      .select('channel_id,result,created_at')
      .eq('kind', 'channel_map')
      .eq('status', 'completed')
      .order('created_at', { ascending: false }),
  ])
  if (channelsResult.error) throw channelsResult.error
  if (settingsResult.error) throw settingsResult.error

  const settingsByChannel = new Map<string, ChannelSettings>()
  for (const settings of settingsResult.data ?? []) {
    settingsByChannel.set(settings.channel_id, settings)
  }
  const profileByChannel = new Map<string, { profile: Record<string, unknown>; generated_at: string }>()
  for (const run of profilesResult.data ?? []) {
    const channelId = typeof run.channel_id === 'string' ? run.channel_id : ''
    if (!channelId || profileByChannel.has(channelId)) continue
    const result =
      run.result && typeof run.result === 'object' && !Array.isArray(run.result)
        ? (run.result as Record<string, unknown>)
        : null
    if (!result) continue
    const rawProfile =
      result.channel_profile && typeof result.channel_profile === 'object' && !Array.isArray(result.channel_profile)
        ? (result.channel_profile as Record<string, unknown>)
        : result.segment && typeof result.segment === 'object' && !Array.isArray(result.segment)
          ? (result.segment as Record<string, unknown>)
          : null
    if (!rawProfile) continue
    profileByChannel.set(channelId, {
      profile: rawProfile,
      generated_at: typeof run.created_at === 'string' ? run.created_at : '',
    })
  }

  return (channelsResult.data ?? []).map((channel) => {
    const profileInfo = profileByChannel.get(channel.id)
    return {
      ...channel,
      channel_settings: settingsByChannel.get(channel.id) ?? null,
      channel_profile: profileInfo?.profile ?? null,
      profile_generated_at: profileInfo?.generated_at ?? null,
    }
  })
}

export async function listChannelsLite(): Promise<ChannelLite[]> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('channels')
    .select('id, title, is_owned')
    .order('title', { ascending: true })
  if (error) throw error
  return data ?? []
}

export async function createChannel(input: ChannelInput): Promise<ChannelWithSettings> {
  const client = requireSupabase()
  const userId = await requireUserId()

  const { data: channel, error } = await client
    .from('channels')
    .insert({
      user_id: userId,
      title: input.title,
      youtube_channel_id: input.youtube_channel_id,
      handle: input.handle,
      url: input.url,
      description: input.description,
      niche: input.niche,
      is_owned: input.is_owned,
    })
    .select('*')
    .single()
  if (error) throw error

  const { data: settings, error: settingsError } = await client
    .from('channel_settings')
    .insert({
      channel_id: channel.id,
      user_id: userId,
      ...input.settings,
    })
    .select('*')
    .single()

  if (settingsError) {
    await client.from('channels').delete().eq('id', channel.id)
    throw settingsError
  }

  await recordOperation({
    action: 'channel.created',
    entity_type: 'channel',
    entity_id: channel.id,
    detail: { title: channel.title, is_owned: channel.is_owned },
  })

  return { ...channel, channel_settings: settings }
}

export async function updateChannel(
  id: string,
  input: ChannelInput,
): Promise<ChannelWithSettings> {
  const client = requireSupabase()
  const userId = await requireUserId()

  const { data: channel, error } = await client
    .from('channels')
    .update({
      title: input.title,
      youtube_channel_id: input.youtube_channel_id,
      handle: input.handle,
      url: input.url,
      description: input.description,
      niche: input.niche,
      is_owned: input.is_owned,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error

  const { data: settings, error: settingsError } = await client
    .from('channel_settings')
    .upsert(
      {
        channel_id: id,
        user_id: userId,
        ...input.settings,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'channel_id' },
    )
    .select('*')
    .single()
  if (settingsError) throw settingsError

  await recordOperation({
    action: 'channel.updated',
    entity_type: 'channel',
    entity_id: id,
    detail: { title: channel.title },
  })

  return { ...channel, channel_settings: settings }
}

export async function deleteChannel(id: string): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.from('channels').delete().eq('id', id)
  if (error) throw error
  await recordOperation({
    action: 'channel.deleted',
    entity_type: 'channel',
    entity_id: id,
  })
}
