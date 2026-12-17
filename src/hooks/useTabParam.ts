import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'

export function useTabParam<T extends string>(validValues: readonly T[], fallback: T) {
  const [searchParams, setSearchParams] = useSearchParams()
  const requested = searchParams.get('aba')
  const value = (validValues as readonly string[]).includes(requested ?? '')
    ? (requested as T)
    : fallback

  const setValue = useCallback(
    (next: T) => {
      setSearchParams(
        (current) => {
          const params = new URLSearchParams(current)
          if (next === fallback) params.delete('aba')
          else params.set('aba', next)
          return params
        },
        { replace: true },
      )
    },
    [fallback, setSearchParams],
  )

  return [value, setValue] as const
}
