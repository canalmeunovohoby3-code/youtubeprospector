export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          user_id: string
          display_name: string | null
          preferences: Json
          created_at: string
          updated_at: string
        }
        Insert: {
          user_id: string
          display_name?: string | null
          preferences?: Json
          created_at?: string
          updated_at?: string
        }
        Update: {
          user_id?: string
          display_name?: string | null
          preferences?: Json
          updated_at?: string
        }
        Relationships: []
      }
      channels: {
        Row: {
          id: string
          user_id: string
          youtube_channel_id: string | null
          title: string
          handle: string | null
          url: string | null
          description: string | null
          thumbnail_url: string | null
          niche: string | null
          is_owned: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id?: string
          youtube_channel_id?: string | null
          title: string
          handle?: string | null
          url?: string | null
          description?: string | null
          thumbnail_url?: string | null
          niche?: string | null
          is_owned?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          youtube_channel_id?: string | null
          title?: string
          handle?: string | null
          url?: string | null
          description?: string | null
          thumbnail_url?: string | null
          niche?: string | null
          is_owned?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      channel_settings: {
        Row: {
          channel_id: string
          user_id: string
          target_audience: string | null
          content_pillars: string[]
          language: string
          tone: string | null
          target_duration_minutes: number | null
          monetization_goal: string | null
          notes: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          channel_id: string
          user_id?: string
          target_audience?: string | null
          content_pillars?: string[]
          language?: string
          tone?: string | null
          target_duration_minutes?: number | null
          monetization_goal?: string | null
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          target_audience?: string | null
          content_pillars?: string[]
          language?: string
          tone?: string | null
          target_duration_minutes?: number | null
          monetization_goal?: string | null
          notes?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      research_runs: {
        Row: {
          id: string
          user_id: string
          channel_id: string | null
          kind: 'niche_scan' | 'keyword_scan' | 'outlier_scan' | 'opportunity_scan' | 'competitor_scan' | 'channel_map'
          query: string
          parameters: Json
          status: 'pending' | 'running' | 'completed' | 'failed'
          summary: string | null
          result: Json | null
          model: string | null
          input_tokens: number | null
          output_tokens: number | null
          error_message: string | null
          started_at: string | null
          completed_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          user_id?: string
          channel_id?: string | null
          kind: 'niche_scan' | 'keyword_scan' | 'outlier_scan' | 'opportunity_scan' | 'competitor_scan' | 'channel_map'
          query: string
          parameters?: Json
          status?: 'pending' | 'running' | 'completed' | 'failed'
          summary?: string | null
          result?: Json | null
          model?: string | null
          input_tokens?: number | null
          output_tokens?: number | null
          error_message?: string | null
          started_at?: string | null
          completed_at?: string | null
          created_at?: string
        }
        Update: {
          status?: 'pending' | 'running' | 'completed' | 'failed'
          summary?: string | null
          result?: Json | null
          error_message?: string | null
          input_tokens?: number | null
          output_tokens?: number | null
          started_at?: string | null
          completed_at?: string | null
        }
        Relationships: []
      }
      audits: {
        Row: {
          id: string
          user_id: string
          channel_id: string
          status: 'pending' | 'running' | 'completed' | 'failed'
          summary: string | null
          findings: Json | null
          recommendations: Json | null
          model: string | null
          error_message: string | null
          started_at: string | null
          completed_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          user_id?: string
          channel_id: string
          status?: 'pending' | 'running' | 'completed' | 'failed'
          summary?: string | null
          findings?: Json | null
          recommendations?: Json | null
          model?: string | null
          error_message?: string | null
          started_at?: string | null
          completed_at?: string | null
          created_at?: string
        }
        Update: {
          status?: 'pending' | 'running' | 'completed' | 'failed'
          summary?: string | null
          findings?: Json | null
          recommendations?: Json | null
          error_message?: string | null
          completed_at?: string | null
        }
        Relationships: []
      }
      video_projects: {
        Row: {
          id: string
          user_id: string
          channel_id: string | null
          title: string
          format: 'long_form' | 'short' | 'series' | 'live' | 'podcast'
          content_type: string | null
          niche: string | null
          target_keyword: string | null
          status:
            | 'draft'
            | 'research'
            | 'strategy'
            | 'script'
            | 'storyboard'
            | 'ready'
            | 'scheduled'
            | 'published'
            | 'archived'
          hook: string | null
          strategy: Json | null
          planned_publish_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id?: string
          channel_id?: string | null
          title: string
          format?: 'long_form' | 'short' | 'series' | 'live' | 'podcast'
          content_type?: string | null
          niche?: string | null
          target_keyword?: string | null
          status?:
            | 'draft'
            | 'research'
            | 'strategy'
            | 'script'
            | 'storyboard'
            | 'ready'
            | 'scheduled'
            | 'published'
            | 'archived'
          hook?: string | null
          strategy?: Json | null
          planned_publish_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          channel_id?: string | null
          title?: string
          format?: 'long_form' | 'short' | 'series' | 'live' | 'podcast'
          content_type?: string | null
          niche?: string | null
          target_keyword?: string | null
          status?:
            | 'draft'
            | 'research'
            | 'strategy'
            | 'script'
            | 'storyboard'
            | 'ready'
            | 'scheduled'
            | 'published'
            | 'archived'
          hook?: string | null
          strategy?: Json | null
          planned_publish_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      content_ideas: {
        Row: {
          id: string
          user_id: string
          channel_id: string | null
          research_run_id: string | null
          title: string
          hook: string | null
          angle: string | null
          rationale: string | null
          opportunity_score: number | null
          status: 'backlog' | 'evaluating' | 'approved' | 'rejected' | 'converted'
          source: 'manual' | 'ai_research' | 'ai_opportunity'
          is_favorite: boolean
          analysis: Json | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id?: string
          channel_id?: string | null
          research_run_id?: string | null
          title: string
          hook?: string | null
          angle?: string | null
          rationale?: string | null
          opportunity_score?: number | null
          status?: 'backlog' | 'evaluating' | 'approved' | 'rejected' | 'converted'
          source?: 'manual' | 'ai_research' | 'ai_opportunity'
          is_favorite?: boolean
          analysis?: Json | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          channel_id?: string | null
          title?: string
          hook?: string | null
          angle?: string | null
          rationale?: string | null
          opportunity_score?: number | null
          status?: 'backlog' | 'evaluating' | 'approved' | 'rejected' | 'converted'
          is_favorite?: boolean
          analysis?: Json | null
          updated_at?: string
        }
        Relationships: []
      }
      scripts: {
        Row: {
          id: string
          user_id: string
          project_id: string
          version: number
          status: 'draft' | 'review' | 'approved' | 'archived'
          title: string | null
          hook: string | null
          outline: Json | null
          body: string | null
          estimated_duration_seconds: number | null
          seo: Json | null
          model: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id?: string
          project_id: string
          version?: number
          status?: 'draft' | 'review' | 'approved' | 'archived'
          title?: string | null
          hook?: string | null
          outline?: Json | null
          body?: string | null
          estimated_duration_seconds?: number | null
          seo?: Json | null
          model?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          status?: 'draft' | 'review' | 'approved' | 'archived'
          title?: string | null
          hook?: string | null
          outline?: Json | null
          body?: string | null
          estimated_duration_seconds?: number | null
          seo?: Json | null
          updated_at?: string
        }
        Relationships: []
      }
      scenes: {
        Row: {
          id: string
          user_id: string
          script_id: string
          position: number
          narration: string
          visual_description: string | null
          image_prompt: string | null
          negative_prompt: string | null
          camera_notes: string | null
          duration_seconds: number | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id?: string
          script_id: string
          position: number
          narration: string
          visual_description?: string | null
          image_prompt?: string | null
          negative_prompt?: string | null
          camera_notes?: string | null
          duration_seconds?: number | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          position?: number
          narration?: string
          visual_description?: string | null
          image_prompt?: string | null
          negative_prompt?: string | null
          camera_notes?: string | null
          duration_seconds?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      channel_monitors: {
        Row: {
          id: string
          user_id: string
          channel_id: string
          frequency: 'daily' | 'weekly' | 'monthly' | 'manual'
          is_active: boolean
          last_checked_at: string | null
          next_check_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id?: string
          channel_id: string
          frequency?: 'daily' | 'weekly' | 'monthly' | 'manual'
          is_active?: boolean
          last_checked_at?: string | null
          next_check_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          frequency?: 'daily' | 'weekly' | 'monthly' | 'manual'
          is_active?: boolean
          last_checked_at?: string | null
          next_check_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      video_monitors: {
        Row: {
          id: string
          user_id: string
          channel_id: string
          channel_title: string | null
          youtube_video_id: string
          video_title: string | null
          thumbnail_url: string | null
          published_at: string | null
          duration_seconds: number | null
          research_run_id: string | null
          status: 'active' | 'paused' | 'completed' | 'error'
          first_seen_at: string
          last_checked_at: string | null
          next_check_at: string | null
          last_error: string | null
          error_count: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id?: string
          channel_id: string
          channel_title?: string | null
          youtube_video_id: string
          video_title?: string | null
          thumbnail_url?: string | null
          published_at?: string | null
          duration_seconds?: number | null
          research_run_id?: string | null
          status?: 'active' | 'paused' | 'completed' | 'error'
          first_seen_at?: string
          last_checked_at?: string | null
          next_check_at?: string | null
          last_error?: string | null
          error_count?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          channel_title?: string | null
          video_title?: string | null
          thumbnail_url?: string | null
          published_at?: string | null
          duration_seconds?: number | null
          research_run_id?: string | null
          status?: 'active' | 'paused' | 'completed' | 'error'
          last_checked_at?: string | null
          next_check_at?: string | null
          last_error?: string | null
          error_count?: number
          updated_at?: string
        }
        Relationships: []
      }
      video_snapshots: {
        Row: {
          id: string
          video_monitor_id: string
          user_id: string
          youtube_video_id: string
          views: number | null
          likes: number | null
          comments: number | null
          channel_subscribers: number | null
          captured_at: string
          raw_data: Json | null
        }
        Insert: {
          id?: string
          video_monitor_id: string
          user_id?: string
          youtube_video_id: string
          views?: number | null
          likes?: number | null
          comments?: number | null
          channel_subscribers?: number | null
          captured_at?: string
          raw_data?: Json | null
        }
        Update: {
          views?: number | null
          likes?: number | null
          comments?: number | null
          channel_subscribers?: number | null
          raw_data?: Json | null
        }
        Relationships: []
      }
      channel_snapshots: {
        Row: {
          id: string
          user_id: string
          monitor_id: string
          captured_at: string
          metrics: Json
          raw_data: Json | null
        }
        Insert: {
          id?: string
          user_id?: string
          monitor_id: string
          captured_at?: string
          metrics?: Json
          raw_data?: Json | null
        }
        Update: {
          metrics?: Json
          raw_data?: Json | null
        }
        Relationships: []
      }
      integration_configs: {
        Row: {
          id: string
          user_id: string
          provider: 'deepseek' | 'firecrawl' | 'youtube_data' | 'youtube_analytics'
          is_enabled: boolean
          model: string | null
          settings: Json
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id?: string
          provider: 'deepseek' | 'firecrawl' | 'youtube_data' | 'youtube_analytics'
          is_enabled?: boolean
          model?: string | null
          settings?: Json
          created_at?: string
          updated_at?: string
        }
        Update: {
          is_enabled?: boolean
          model?: string | null
          settings?: Json
          updated_at?: string
        }
        Relationships: []
      }
      operation_logs: {
        Row: {
          id: string
          user_id: string
          action: string
          entity_type: string | null
          entity_id: string | null
          status: 'success' | 'error' | 'info'
          detail: Json
          created_at: string
        }
        Insert: {
          id?: string
          user_id?: string
          action: string
          entity_type?: string | null
          entity_id?: string | null
          status?: 'success' | 'error' | 'info'
          detail?: Json
          created_at?: string
        }
        Update: never
        Relationships: []
      }
    }
    Views: { [_ in never]: never }
    Functions: { [_ in never]: never }
    Enums: { [_ in never]: never }
    CompositeTypes: { [_ in never]: never }
  }
}

export type PublicSchema = Database['public']
export type TableName = keyof PublicSchema['Tables']
export type Tables<T extends TableName> = PublicSchema['Tables'][T]['Row']
export type TablesInsert<T extends TableName> = PublicSchema['Tables'][T]['Insert']
export type TablesUpdate<T extends TableName> = PublicSchema['Tables'][T]['Update']
