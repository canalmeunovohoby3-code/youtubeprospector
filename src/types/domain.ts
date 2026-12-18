import type { Tables } from './database'

export type Profile = Tables<'profiles'>
export type Channel = Tables<'channels'>
export type ChannelSettings = Tables<'channel_settings'>
export type ResearchRun = Tables<'research_runs'>
export type Audit = Tables<'audits'>
export type VideoProject = Tables<'video_projects'>
export type ContentIdea = Tables<'content_ideas'>
export type Script = Tables<'scripts'>
export type Scene = Tables<'scenes'>
export type ChannelMonitor = Tables<'channel_monitors'>
export type ChannelSnapshot = Tables<'channel_snapshots'>
export type IntegrationConfig = Tables<'integration_configs'>
export type OperationLog = Tables<'operation_logs'>

export type ChannelWithSettings = Channel & {
  channel_settings: ChannelSettings | null
  channel_profile?: Record<string, unknown> | null
  profile_generated_at?: string | null
}

export type ProjectWithChannel = VideoProject & {
  channel: Pick<Channel, 'id' | 'title' | 'is_owned'> | null
  script_count?: number
}

export type IdeaWithChannel = ContentIdea & {
  channel: Pick<Channel, 'id' | 'title'> | null
}

export type AuditWithChannel = Audit & {
  channel: Pick<Channel, 'id' | 'title' | 'handle'> | null
}

export type MonitorWithChannel = ChannelMonitor & {
  channel: Pick<Channel, 'id' | 'title' | 'handle' | 'is_owned' | 'thumbnail_url'> | null
  snapshot_count?: number
}

export type IntegrationProvider = IntegrationConfig['provider']

export type KeySource = 'vault' | 'env' | null

export type KeyTestStatus =
  | 'ok'
  | 'invalid'
  | 'credit_exhausted'
  | 'rate_limited'
  | 'unavailable'
  | 'not_configured'
  | 'configuration_error'

export type KeyTestResult = {
  status: KeyTestStatus
  message: string
  httpStatus?: number
  details?: Record<string, unknown>
}

export type FirecrawlKeyInfo = {
  index: number
  configured: boolean
  source: KeySource
}

export type YouTubeAnalyticsConnection = {
  connected: boolean
  channelId: string | null
  channelTitle: string | null
  channelThumbnailUrl: string | null
  connectedAt: string | null
  lastCheckedAt: string | null
  lastCheckOk: boolean | null
  lastCheckMessage: string | null
}

export type IntegrationStatusResponse = {
  providers: {
    deepseek: { configured: boolean; model: string; source: KeySource }
    firecrawl: {
      configured: boolean
      configuredKeys: number
      totalKeys: number
      keys: FirecrawlKeyInfo[]
    }
    youtube_data: { configured: boolean; source: KeySource }
    youtube_analytics: {
      configured: boolean
      oauthReady: boolean
      fields: {
        clientId: { configured: boolean; source: KeySource }
        clientSecret: { configured: boolean; source: KeySource }
        refreshToken: { configured: boolean; source: KeySource }
      }
      connection: YouTubeAnalyticsConnection
    }
  }
  vaultAvailable?: boolean
  serverTime: string
}

export type WorkspacePreferences = {
  default_language?: string
  default_tone?: string
  timezone?: string
}
