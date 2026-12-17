import { createContext } from 'react'

export type Theme = 'dark' | 'light'

export type ThemeContextValue = {
  theme: Theme
  setTheme: (theme: Theme) => void
  toggleTheme: () => void
}

export const THEME_STORAGE_KEY = 'youtube-intelligence-theme'

export const ThemeContext = createContext<ThemeContextValue | null>(null)
