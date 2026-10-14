import { createContext, useContext, useSyncExternalStore } from 'react'
import type { OnlineRun } from '../data/onlineRun.ts'

export const OnlineRunContext = createContext<OnlineRun | null>(null)
export function useOnlineRun() { return useContext(OnlineRunContext) }
const empty = () => null
const noop = () => () => {}
export function useOnlineRunState() {
  const run = useOnlineRun()
  return useSyncExternalStore(run?.subscribe ?? noop, run?.snapshot ?? empty)
}
