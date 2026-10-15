import { useEffect, useState, type ReactNode } from 'react'
import { OnlineRun } from '../data/onlineRun.ts'
import { useAccount } from './accountContext.ts'
import { OnlineRunContext } from './onlineRunContext.ts'

export function OnlineRunProvider({ gameId, version, children, localOnly = false }: { gameId: string; version: number; children: ReactNode; localOnly?: boolean }) {
  const { store } = useAccount()
  const [run] = useState(() => new OnlineRun(gameId, version, store, localOnly))
  useEffect(() => run.connect(), [run])
  return <OnlineRunContext.Provider value={run}>{children}</OnlineRunContext.Provider>
}
