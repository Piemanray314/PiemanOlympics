import { createContext, useContext, useLayoutEffect } from 'react'
import type { QuickRetry } from '../data/quickRetry.ts'

export const QuickRetryContext = createContext<QuickRetry | null>(null)

export function useQuickRetryStart(onPlay: () => void, prepare?: () => void | Promise<unknown>) {
  const retry = useContext(QuickRetryContext)
  useLayoutEffect(() => {
    retry?.register(onPlay, prepare)
  }, [retry, onPlay, prepare])
}
