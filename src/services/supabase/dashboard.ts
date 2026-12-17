import type { OperationLog } from '@/types/domain'
import { requireSupabase } from './client'

export type ActivityPoint = {
  dateKey: string
  label: string
  count: number
}

export type DashboardData = {
  counts: {
    channels: number
    ownedChannels: number
    competitorChannels: number
    projects: number
    ideas: number
    scripts: number
    activeMonitors: number
  }
  projectStatus: Record<string, number>
  ideaStatus: Record<string, number>
  activity: ActivityPoint[]
  recentLogs: OperationLog[]
}

function localDateKey(date: Date): string {
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export async function getDashboardData(): Promise<DashboardData> {
  const client = requireSupabase()
  const sevenDaysAgo = new Date()
  sevenDaysAgo.setHours(0, 0, 0, 0)
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6)

  const [channelsResult, projectsResult, ideasResult, scriptsResult, monitorsResult, logsResult, activityResult] =
    await Promise.all([
      client.from('channels').select('id, is_owned'),
      client.from('video_projects').select('id, status'),
      client.from('content_ideas').select('id, status'),
      client.from('scripts').select('id'),
      client.from('channel_monitors').select('id, is_active'),
      client
        .from('operation_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(8),
      client
        .from('operation_logs')
        .select('created_at')
        .gte('created_at', sevenDaysAgo.toISOString()),
    ])

  const results = [
    channelsResult,
    projectsResult,
    ideasResult,
    scriptsResult,
    monitorsResult,
    logsResult,
    activityResult,
  ]
  for (const result of results) {
    if (result.error) throw result.error
  }

  const channels = channelsResult.data ?? []
  const projects = projectsResult.data ?? []
  const ideas = ideasResult.data ?? []
  const monitors = monitorsResult.data ?? []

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

  return {
    counts: {
      channels: channels.length,
      ownedChannels: channels.filter((channel) => channel.is_owned).length,
      competitorChannels: channels.filter((channel) => !channel.is_owned).length,
      projects: projects.length,
      ideas: ideas.length,
      scripts: (scriptsResult.data ?? []).length,
      activeMonitors: monitors.filter((monitor) => monitor.is_active).length,
    },
    projectStatus,
    ideaStatus,
    activity,
    recentLogs: logsResult.data ?? [],
  }
}
