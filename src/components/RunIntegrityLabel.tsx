import { useContext, useSyncExternalStore } from 'react'
import { RunIntegrityContext } from './runIntegrityContext'
import { useOnlineRun } from './onlineRunContext.ts'
import { displayFlag } from '../data/runFlags.ts'

const subscribeEmpty = () => () => { }
const pure = () => false
const noRun = () => null

export function RunIntegrityLabel() {
  const integrity = useContext(RunIntegrityContext)
  const impure = useSyncExternalStore(integrity?.subscribe ?? subscribeEmpty, integrity?.snapshot ?? pure, pure)
  const online = useOnlineRun()
  const run = useSyncExternalStore(online?.subscribe ?? subscribeEmpty, online?.snapshot ?? noRun)
  const flag = displayFlag([...(run?.flags ?? []), ...(impure ? ['impure' as const] : [])])
  return flag ? <span className="run-integrity-label" role="status"> · {flag}</span> : null
}
