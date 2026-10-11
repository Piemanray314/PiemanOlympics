import { useState } from 'react'
import { formatScore, type RunRecord } from '../types/records.ts'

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
              <strong>{formatScore(r.score, precision)} Points{r.impure && <span className="run-integrity-label"> · Impure</span>}</strong>
              <time dateTime={r.completedAt}>{recordTimeFormatter.format(new Date(r.completedAt))}</time>
            </li>
          ))}</ol>}
    </section>
  )
}

export function OnlineLeaderboard() {
  const [scope, setScope] = useState('Global')
  const [period, setPeriod] = useState('All Time')
  return (
    <section className="leaderboard-panel" aria-labelledby="online-leaderboard-title">
      <h2 id="online-leaderboard-title">Leaderboards</h2>
      <label>Leaderboard scope<select value={scope} onChange={(e) => setScope(e.target.value)}>{['Global', 'Country', 'Friends'].map((s) => <option key={s}>{s}</option>)}</select></label>
      <label>Time period<select value={period} onChange={(e) => setPeriod(e.target.value)}>{['Daily', 'Weekly', 'Monthly', 'Yearly', 'All Time'].map((p) => <option key={p}>{p}</option>)}</select></label>
      <p role="status">{scope} · {period}: Coming soon.</p>
      <p className="leaderboard-note">Online rankings are separate from your browser’s personal records.</p>
    </section>
  )
}
