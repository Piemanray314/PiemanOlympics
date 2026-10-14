import { useOnlineRunState } from './onlineRunContext.ts'

export function OnlineRunStatus() {
  const state = useOnlineRunState()
  if (!state) return null
  return <div className="online-run-status" role="status"><span>{state.eligibility}</span>{state.submission && <span>{state.submission}</span>}</div>
}
