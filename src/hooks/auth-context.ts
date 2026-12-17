import { createContext } from 'react'
import type { Session, User } from '@supabase/supabase-js'

export type AuthResult = {
  error: string | null
  needsConfirmation?: boolean
}

export type AuthContextValue = {
  configured: boolean
  previewMode: boolean
  loading: boolean
  session: Session | null
  user: User | null
  signIn: (email: string, password: string) => Promise<AuthResult>
  signUp: (email: string, password: string) => Promise<AuthResult>
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)
