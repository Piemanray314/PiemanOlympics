import { useEffect, useState, type ReactNode } from 'react'
import { OnlineRun } from '../data/onlineRun.ts'
import { useAccount } from './accountContext.ts'
import { OnlineRunContext } from './onlineRunContext.ts'

export function OnlineRunProvider({ gameId, version, children }: { gameId: string; version: number; children: ReactNode }) {
  const { store } = useAccount()
  const [run] = useState(() => new OnlineRun(gameId, version, store))
  useEffect(() => run.connect(), [run])
  return <OnlineRunContext.Provider value={run}>{children}</OnlineRunContext.Provider>
}
