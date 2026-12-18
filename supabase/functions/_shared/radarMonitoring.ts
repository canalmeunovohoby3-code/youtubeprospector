import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'

type SnapshotSeedVideo = {
  video_id: string
  channel_id: string
  channel_title?: string | null
  title?: string | null
  thumbnail_url?: string | null
  published_at?: string | null
  duration_seconds?: number | null
  view_count?: number | null
  like_count?: number | null
  comment_count?: number | null
  subscriber_count?: number | null
}

export async function seedVideoMonitoring(
  client: SupabaseClient,
  userId: string,
  researchRunId: string | null,
  videos: SnapshotSeedVideo[],
): Promise<{ monitors: number; snapshots: number; warning: string | null }> {
  if (videos.length === 0) return { monitors: 0, snapshots: 0, warning: null }
  const now = new Date()
  const nowIso = now.toISOString()
  const uniqueVideos = Array.from(new Map(videos.map((video) => [video.video_id, video])).values())
  try {
    const monitorRows = uniqueVideos.map((video) => {
      const published = video.published_at ? new Date(video.published_at).getTime() : null
      const ageDays = published !== null && Number.isFinite(published) ? (now.getTime() - published) / 86400000 : null
      const nextCheck =
        ageDays !== null && ageDays > 90
          ? null
          : new Date(now.getTime() + (ageDays !== null && ageDays <= 14 ? 3 : 24) * 3600000).toISOString()
      return {
        user_id: userId,
        channel_id: video.channel_id,
        channel_title: video.channel_title ?? null,
        youtube_video_id: video.video_id,
        video_title: video.title ?? null,
        thumbnail_url: video.thumbnail_url ?? null,
        published_at: video.published_at ?? null,
        duration_seconds: video.duration_seconds ?? null,
        research_run_id: researchRunId,
        status: ageDays !== null && ageDays > 90 ? 'completed' : 'active',
        next_check_at: nextCheck,
        last_checked_at: nowIso,
        last_error: null,
        error_count: 0,
        updated_at: nowIso,
      }
    })
    const { data: monitorData, error: monitorError } = await client
      .from('video_monitors')
      .upsert(monitorRows, { onConflict: 'user_id,youtube_video_id' })
      .select('id,youtube_video_id')
    if (monitorError) {
      return {
        monitors: 0,
        snapshots: 0,
        warning: `Não foi possível registrar vídeos para monitoramento (migration de monitoramento aplicada?): ${monitorError.message.slice(0, 140)}`,
      }
    }
    const monitorByVideo = new Map<string, string>()
    for (const row of monitorData ?? []) {
      if (row?.youtube_video_id && row?.id) monitorByVideo.set(String(row.youtube_video_id), String(row.id))
    }
    const snapshotRows = uniqueVideos
      .map((video) => {
        const monitorId = monitorByVideo.get(video.video_id)
        if (!monitorId) return null
        return {
          video_monitor_id: monitorId,
          user_id: userId,
          youtube_video_id: video.video_id,
          views: video.view_count ?? null,
          likes: video.like_count ?? null,
          comments: video.comment_count ?? null,
          channel_subscribers: video.subscriber_count ?? null,
          captured_at: nowIso,
          raw_data: {
            title: video.title ?? null,
            channel_title: video.channel_title ?? null,
            published_at: video.published_at ?? null,
            duration_seconds: video.duration_seconds ?? null,
            thumbnail_url: video.thumbnail_url ?? null,
            source: 'radar_initial_snapshot',
          },
        }
      })
      .filter((row): row is NonNullable<typeof row> => row !== null)
    let snapshots = 0
    if (snapshotRows.length > 0) {
      const { error: snapshotError } = await client
        .from('video_snapshots')
        .upsert(snapshotRows, { onConflict: 'video_monitor_id,captured_at', ignoreDuplicates: true })
      if (snapshotError) {
        return {
          monitors: monitorByVideo.size,
          snapshots: 0,
          warning: `Monitores salvos, mas snapshots iniciais falharam: ${snapshotError.message.slice(0, 140)}`,
        }
      }
      snapshots = snapshotRows.length
    }
    return { monitors: monitorByVideo.size, snapshots, warning: null }
  } catch (error) {
    return {
      monitors: 0,
      snapshots: 0,
      warning: `Monitoramento histórico indisponível nesta execução: ${(error instanceof Error ? error.message : 'erro').slice(0, 140)}`,
    }
  }
}
