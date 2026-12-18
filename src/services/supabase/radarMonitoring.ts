import { requireSupabase } from './client'

export type VideoMonitorWithMetrics = {
  id: string
  youtube_video_id: string
  video_title: string | null
  channel_title: string | null
  thumbnail_url: string | null
  published_at: string | null
  status: string
  next_check_at: string | null
  last_checked_at: string | null
  last_error: string | null
  snapshots_count: number
  latest_views: number | null
  latest_captured_at: string | null
  vph_24h: number | null
  acceleration: number | null
}

type SnapshotRow = {
  video_monitor_id: string
  views: number | null
  captured_at: string
}

function computeVelocity(snapshots: SnapshotRow[]): { vph_24h: number | null; acceleration: number | null } {
  const valid = snapshots
    .filter((item) => typeof item.captured_at === 'string' && typeof item.views === 'number')
    .sort((a, b) => new Date(a.captured_at).getTime() - new Date(b.captured_at).getTime())
  if (valid.length < 2) return { vph_24h: null, acceleration: null }
  const latest = valid[valid.length - 1]
  const latestTime = new Date(latest.captured_at).getTime()
  const findBefore = (hours: number): SnapshotRow | null => {
    const target = latestTime - hours * 3600000
    let best: SnapshotRow | null = null
    for (const point of valid.slice(0, -1)) {
      const time = new Date(point.captured_at).getTime()
      if (time <= target && (!best || time > new Date(best.captured_at).getTime())) best = point
    }
    return best
  }
  const calc = (hours: number): number | null => {
    const start = findBefore(hours)
    if (!start || start.views === null || latest.views === null) return null
    const dt = (latestTime - new Date(start.captured_at).getTime()) / 3600000
    if (dt <= 0) return null
    return Math.round((Math.max(0, latest.views - start.views) / dt) * 100) / 100
  }
  const vph24 = calc(24)
  const vph48 = calc(48)
  const acceleration =
    vph24 !== null && vph48 !== null && vph48 > 0
      ? Math.round((vph24 / Math.max(0.01, vph48 * 2 - vph24)) * 100) / 100
      : null
  return { vph_24h: vph24, acceleration }
}

export async function listVideoMonitors(): Promise<VideoMonitorWithMetrics[]> {
  const client = requireSupabase()
  try {
    const { data: monitors, error } = await client
      .from('video_monitors')
      .select('*')
      .order('last_checked_at', { ascending: false, nullsFirst: false })
      .limit(100)
    if (error || !Array.isArray(monitors) || monitors.length === 0) return []
    const ids = monitors.map((monitor) => monitor.id)
    const { data: snapshots, error: snapshotsError } = await client
      .from('video_snapshots')
      .select('video_monitor_id,views,captured_at')
      .in('video_monitor_id', ids)
      .order('captured_at', { ascending: false })
      .limit(1500)
    if (snapshotsError) {
      // Tabela pode não existir antes da migration de monitoramento ser aplicada.
      return []
    }
    const byMonitor = new Map<string, SnapshotRow[]>()
    for (const row of (snapshots ?? []) as SnapshotRow[]) {
      const list = byMonitor.get(row.video_monitor_id) ?? []
      list.push(row)
      byMonitor.set(row.video_monitor_id, list)
    }
    return monitors.map((monitor) => {
      const list = byMonitor.get(monitor.id) ?? []
      const sorted = [...list].sort(
        (a, b) => new Date(b.captured_at).getTime() - new Date(a.captured_at).getTime(),
      )
      const latest = sorted[0] ?? null
      const velocity = computeVelocity(list)
      return {
        id: monitor.id as string,
        youtube_video_id: String(monitor.youtube_video_id ?? ''),
        video_title: typeof monitor.video_title === 'string' ? monitor.video_title : null,
        channel_title: typeof monitor.channel_title === 'string' ? monitor.channel_title : null,
        thumbnail_url: typeof monitor.thumbnail_url === 'string' ? monitor.thumbnail_url : null,
        published_at: typeof monitor.published_at === 'string' ? monitor.published_at : null,
        status: typeof monitor.status === 'string' ? monitor.status : 'active',
        next_check_at: typeof monitor.next_check_at === 'string' ? monitor.next_check_at : null,
        last_checked_at: typeof monitor.last_checked_at === 'string' ? monitor.last_checked_at : null,
        last_error: typeof monitor.last_error === 'string' ? monitor.last_error : null,
        snapshots_count: list.length,
        latest_views: latest?.views ?? null,
        latest_captured_at: latest?.captured_at ?? null,
        vph_24h: velocity.vph_24h,
        acceleration: velocity.acceleration,
      }
    })
  } catch {
    // Compatibilidade antes da migration de monitoramento.
    return []
  }
}
