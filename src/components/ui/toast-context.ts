import { createContext } from 'react'

export type ToastTone = 'success' | 'error' | 'info'

export type ToastOptions = {
  title: string
  description?: string
  tone?: ToastTone
}

export type ToastContextValue = {
  toast: (options: ToastOptions) => void
}

export const ToastContext = createContext<ToastContextValue | null>(null)
