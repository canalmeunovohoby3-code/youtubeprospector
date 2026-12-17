import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react'
import { getErrorMessage } from '@/lib/utils'

type QueryState<T> = {
  data: T | null
  loading: boolean
  error: string | null
}

export function useQuery<T>(loader: () => Promise<T>, deps: DependencyList) {
  const [state, setState] = useState<QueryState<T>>({
    data: null,
    loading: true,
    error: null,
  })
  const [tick, setTick] = useState(0)
  const loaderRef = useRef(loader)

  useEffect(() => {
    loaderRef.current = loader
  })

  useEffect(() => {
    let active = true
    setState((previous) => ({ ...previous, loading: true, error: null }))
    loaderRef.current().then(
      (data) => {
        if (active) setState({ data, loading: false, error: null })
      },
      (error: unknown) => {
        if (active) {
          setState((previous) => ({
            data: previous.data,
            loading: false,
            error: getErrorMessage(error),
          }))
        }
      },
    )
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])

  const reload = useCallback(() => {
    setTick((value) => value + 1)
  }, [])

  const setData = useCallback((updater: T | ((previous: T | null) => T | null)) => {
    setState((previous) => ({
      ...previous,
      data:
        typeof updater === 'function'
          ? (updater as (previous: T | null) => T | null)(previous.data)
          : updater,
    }))
  }, [])

  return { ...state, reload, setData }
}
