import type { OperationLog } from '@/types/domain'
import { requireSupabase } from './client'

export type ActivityPoint = {
  dateKey: string
  label: string
  count: number
}

export type SnapshotSummary = {
  channel_id: string
  channel_title: string
  captured_at: string
  subscriber_count: number | null
  view_count: number | null
  outliers_count: number
  private_analytics_available: boolean
  private_views: number | null
  private_minutes: number | null
}

export type DashboardData = {
  counts: {
    channels: number
    ownedChannels: number
    competitorChannels: number
    projects: number
    plannedVideos: number
    ideas: number
    scripts: number
    researchRuns: number
    activeMonitors: number
  }
  projectStatus: Record<string, number>
  ideaStatus: Record<string, number>
  activity: ActivityPoint[]
  recentLogs: OperationLog[]
  latestSnapshots: SnapshotSummary[]
}

function localDateKey(date: Date): string {
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export async function getDashboardData(): Promise<DashboardData> {
  const client = requireSupabase()
  const sevenDaysAgo = new Date()
  sevenDaysAgo.setHours(0, 0, 0, 0)
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6)

  const [
    channelsResult,
    projectsResult,
    ideasResult,
    scriptsResult,
    researchResult,
    monitorsResult,
    logsResult,
    activityResult,
    snapshotsResult,
  ] = await Promise.all([
    client.from('channels').select('id, title, is_owned'),
    client.from('video_projects').select('id, status, planned_publish_at'),
    client.from('content_ideas').select('id, status'),
    client.from('scripts').select('id'),
    client.from('research_runs').select('id'),
    client.from('channel_monitors').select('id, channel_id, is_active'),
    client
      .from('operation_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(8),
    client
      .from('operation_logs')
      .select('created_at')
      .gte('created_at', sevenDaysAgo.toISOString()),
    client
      .from('channel_snapshots')
      .select('monitor_id, captured_at, metrics')
      .order('captured_at', { ascending: false })
      .limit(100),
  ])

  const results = [
    channelsResult,
    projectsResult,
    ideasResult,
    scriptsResult,
    researchResult,
    monitorsResult,
    logsResult,
    activityResult,
    snapshotsResult,
  ]
  for (const result of results) {
    if (result.error) throw result.error
  }

  const channels = channelsResult.data ?? []
  const projects = projectsResult.data ?? []
  const ideas = ideasResult.data ?? []
  const monitors = monitorsResult.data ?? []

  const channelTitleById = new Map<string, string>()
  for (const channel of channels) channelTitleById.set(channel.id, channel.title)
  const monitorChannelById = new Map<string, string>()
  for (const monitor of monitors) monitorChannelById.set(monitor.id, monitor.channel_id)

  const projectStatus: Record<string, number> = {}
  for (const project of projects) {
    projectStatus[project.status] = (projectStatus[project.status] ?? 0) + 1
  }
  const ideaStatus: Record<string, number> = {}
  for (const idea of ideas) {
    ideaStatus[idea.status] = (ideaStatus[idea.status] ?? 0) + 1
  }

  const activityMap = new Map<string, number>()
  for (const log of activityResult.data ?? []) {
    const key = localDateKey(new Date(log.created_at))
    activityMap.set(key, (activityMap.get(key) ?? 0) + 1)
  }

  const activity: ActivityPoint[] = []
  for (let offset = 6; offset >= 0; offset -= 1) {
    const day = new Date()
    day.setHours(0, 0, 0, 0)
    day.setDate(day.getDate() - offset)
    const key = localDateKey(day)
    activity.push({
      dateKey: key,
      label: new Intl.DateTimeFormat('pt-BR', { weekday: 'short' }).format(day).replace('.', ''),
      count: activityMap.get(key) ?? 0,
    })
  }

  const seenMonitors = new Set<string>()
  const latestSnapshots: SnapshotSummary[] = []
  for (const snapshot of snapshotsResult.data ?? []) {
    if (seenMonitors.has(snapshot.monitor_id)) continue
    const channelId = monitorChannelById.get(snapshot.monitor_id)
    if (!channelId) continue
    seenMonitors.add(snapshot.monitor_id)
    const metrics =
      snapshot.metrics && typeof snapshot.metrics === 'object' && !Array.isArray(snapshot.metrics)
        ? (snapshot.metrics as Record<string, unknown>)
        : {}
    const privateRaw =
      metrics.private_analytics &&
      typeof metrics.private_analytics === 'object' &&
      !Array.isArray(metrics.private_analytics)
        ? (metrics.private_analytics as Record<string, unknown>)
        : {}
    latestSnapshots.push({
      channel_id: channelId,
      channel_title: channelTitleById.get(channelId) ?? 'Canal',
      captured_at: snapshot.captured_at,
      subscriber_count: numberOrNull(metrics.subscriber_count),
      view_count: numberOrNull(metrics.view_count),
      outliers_count: numberOrNull(metrics.outliers_count) ?? 0,
      private_analytics_available: privateRaw.available === true,
      private_views: numberOrNull(privateRaw.views),
      private_minutes: numberOrNull(privateRaw.estimated_minutes_watched),
    })
    if (latestSnapshots.length >= 6) break
  }

  return {
    counts: {
      channels: channels.length,
      ownedChannels: channels.filter((channel) => channel.is_owned).length,
      competitorChannels: channels.filter((channel) => !channel.is_owned).length,
      projects: projects.length,
      plannedVideos: projects.filter((project) => Boolean(project.planned_publish_at)).length,
      ideas: ideas.length,
      scripts: (scriptsResult.data ?? []).length,
      researchRuns: (researchResult.data ?? []).length,
      activeMonitors: monitors.filter((monitor) => monitor.is_active).length,
    },
    projectStatus,
    ideaStatus,
    activity,
    recentLogs: logsResult.data ?? [],
    latestSnapshots,
  }
}
