import { createContext, useContext, useEffect, useState } from 'react'
import { RunIntegrity } from '../data/runIntegrity.ts'

export const RunIntegrityContext = createContext<RunIntegrity | null>(null)

export function useRunIntegrity() {
  const shared = useContext(RunIntegrityContext)
  const [fallback] = useState(() => new RunIntegrity())
  const integrity = shared ?? fallback
  useEffect(() => {
    const blur = () => integrity.loseFocus()
    const visibility = () => { if (document.hidden) integrity.loseFocus() }
    window.addEventListener('blur', blur)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      window.removeEventListener('blur', blur)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [integrity])
  return integrity
}
