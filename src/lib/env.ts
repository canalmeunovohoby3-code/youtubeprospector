export const env = {
  supabaseUrl: (import.meta.env.VITE_SUPABASE_URL ?? '').trim(),
  supabaseAnonKey: (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim(),
  allowSignup: import.meta.env.VITE_ALLOW_SIGNUP === 'true',
} as const

export const isSupabaseConfigured = Boolean(env.supabaseUrl && env.supabaseAnonKey)
export const isDev = import.meta.env.DEV
export const isPreviewMode = !isSupabaseConfigured && isDev

export const APP_NAME = 'YouTube Intelligence'
export const APP_VERSION = '0.1.0'
export const APP_PHASE = 'Fase 1 · Fundação'
