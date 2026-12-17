import { invokeEdgeFunction } from './edge'

export type YouTubeChannelResult = {
  channel: {
    id: string
    title: string
    handle: string | null
    description: string
    thumbnailUrl: string | null
    subscriberCount: number | null
    videoCount: number | null
    viewCount: number | null
    uploadsPlaylistId: string | null
  } | null
}

export type YouTubeVideoResult = {
  videoId: string
  title: string
  channelId: string
  channelTitle: string
  publishedAt: string
  thumbnailUrl: string | null
  viewCount: number | null
  likeCount: number | null
  commentCount: number | null
  durationSeconds: number | null
  tags?: string[]
}

export type YouTubeSearchResult = {
  videos: YouTubeVideoResult[]
  nextPageToken: string | null
}

export async function youtubeGetChannel(params: {
  id?: string
  handle?: string
}): Promise<YouTubeChannelResult> {
  return invokeEdgeFunction<YouTubeChannelResult>('youtube-proxy', {
    action: 'channel',
    ...params,
  })
}

export async function youtubeSearchVideos(params: {
  query: string
  maxResults?: number
  order?: 'relevance' | 'date' | 'viewCount' | 'rating'
  publishedAfter?: string
}): Promise<YouTubeSearchResult> {
  return invokeEdgeFunction<YouTubeSearchResult>('youtube-proxy', {
    action: 'search_videos',
    ...params,
  })
}
