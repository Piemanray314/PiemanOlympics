import { useSyncExternalStore } from 'react'
import { useOnlineRun } from './onlineRunContext.ts'

const empty = () => null
const noop = () => () => {}
export function OnlineRunStatus() {
  const run = useOnlineRun()
  const state = useSyncExternalStore(run?.subscribe ?? noop, run?.snapshot ?? empty)
  if (!state) return null
  return <div className="online-run-status" role="status"><span>{state.eligibility}</span>{state.submission && <span>{state.submission}</span>}</div>
}
