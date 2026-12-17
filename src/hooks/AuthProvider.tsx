import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { isPreviewMode, isSupabaseConfigured } from '@/lib/env'
import { getErrorMessage } from '@/lib/utils'
import { signInWithPassword, signOut as signOutRequest, signUpWithPassword } from '@/services/supabase/auth'
import { supabase } from '@/services/supabase/client'
import { AuthContext, type AuthContextValue, type AuthResult } from './auth-context'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(isSupabaseConfigured)

  useEffect(() => {
    if (!supabase) return
    let active = true

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setSession(data.session)
      setLoading(false)
    })

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      setLoading(false)
    })

    return () => {
      active = false
      subscription.subscription.unsubscribe()
    }
  }, [])

  const signIn = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    if (!supabase) {
      return { error: 'Supabase não configurado. Preencha o arquivo .env.local.' }
    }
    try {
      await signInWithPassword(email, password)
      return { error: null }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  }, [])

  const signUp = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    if (!supabase) {
      return { error: 'Supabase não configurado. Preencha o arquivo .env.local.' }
    }
    try {
      const result = await signUpWithPassword(email, password)
      return { error: null, needsConfirmation: result.needsConfirmation }
    } catch (error) {
      return { error: getErrorMessage(error) }
    }
  }, [])

  const signOut = useCallback(async () => {
    if (!supabase) return
    try {
      await signOutRequest()
    } catch {
      // A sessão local é limpa mesmo se a chamada remota falhar.
      setSession(null)
    }
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      configured: isSupabaseConfigured,
      previewMode: isPreviewMode,
      loading,
      session,
      user: session?.user ?? null,
      signIn,
      signUp,
      signOut,
    }),
    [loading, session, signIn, signUp, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
