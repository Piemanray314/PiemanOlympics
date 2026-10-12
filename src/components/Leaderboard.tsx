import { useSyncExternalStore } from 'react'
import { useOnlineRun } from './onlineRunContext.ts'
import { GlobalLeaderboard } from './GlobalLeaderboard.tsx'
import { formatScore, type RunRecord } from '../types/records.ts'
import { displayFlag, recordFlags } from '../data/runFlags.ts'

const recordTimeFormatter = new Intl.DateTimeFormat(undefined, {
  year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit',
})

export function PersonalLeaderboard({ records, precision, mode, unavailable }: {
  records: readonly RunRecord[]
  precision: 0 | 1 | 2
  mode: string
  unavailable: boolean
}) {
  return (
    <section className="leaderboard-panel" aria-labelledby="personal-record-title">
      <h2 id="personal-record-title">Personal Top 10</h2>
      <p className="leaderboard-note">{mode} · All Time<br />This browser only</p>
      {unavailable ? <p role="status">Records unavailable. Browser storage may be blocked, damaged, or incompatible.</p>
        : records.length === 0 ? <p>No completed records yet.</p>
          : <ol className="personal-rankings">{records.slice(0, 10).map((r) => (
            <li key={r.runId}>
              <strong>{formatScore(r.score, precision)} Points{displayFlag(recordFlags(r)) && <span className="run-integrity-label"> · {displayFlag(recordFlags(r))}</span>}</strong>
              <time dateTime={r.completedAt}>{recordTimeFormatter.format(new Date(r.completedAt))}</time>
            </li>
          ))}</ol>}
    </section>
  )
}

export function OnlineLeaderboard() {
  const run = useOnlineRun()
  const state = useSyncExternalStore(run?.subscribe ?? noSubscribe, run?.snapshot ?? noSnapshot)
  return run && state ? <GlobalLeaderboard gameId={run.gameId} difficulty={state.difficulty} version={run.version} />
    : <p>Global leaderboards are available on the Leaderboards page.</p>
}

const noSubscribe = () => () => {}
const noSnapshot = () => null
