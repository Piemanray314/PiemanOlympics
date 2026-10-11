import { useState, type ReactNode } from 'react'
import { RunIntegrity } from '../data/runIntegrity.ts'
import { RunIntegrityContext } from './runIntegrityContext'

export function RunIntegrityProvider({ children }: { children: ReactNode }) {
  const [integrity] = useState(() => new RunIntegrity())
  return <RunIntegrityContext.Provider value={integrity}>{children}</RunIntegrityContext.Provider>
}
