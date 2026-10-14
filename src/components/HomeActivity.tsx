import { useEffect, useState } from 'react'
import { api } from '../data/account.ts'
import { displayFlag } from '../data/runFlags.ts'
import { gameRegistry } from '../games/registry.ts'
import { categoryAppearance } from '../games/categories.ts'
import { formatScore } from '../types/records.ts'
import type { ActivityEntry, ActivityResponse } from '../types/online.ts'

function ActivityRow({ entry }: { entry: ActivityEntry }) {
  const game = gameRegistry.find(g => g.id === entry.gameId)
  if (!game) return null
  const difficulty = { normal: 'Normal', hard: 'Hard', pieman: 'Pieman' }[entry.difficultyId] ?? entry.difficultyId
  const flag = displayFlag(entry.tags)
  return <li className="board-row">
    {entry.player.avatarUrl ? <img className="board-avatar" src={entry.player.avatarUrl} alt="" width="44" height="44" referrerPolicy="no-referrer" loading="lazy" />
      : <span className="board-avatar board-avatar-placeholder" aria-hidden="true">{entry.player.displayName.slice(0, 1)}</span>}
    <div className="board-row-content">
      <span className="leaderboard-player"><span>{entry.player.displayName}</span>
        {entry.player.skillRank !== null && <span className="overall-skill-rank" aria-label={`Global Skill Level rank ${entry.player.skillRank}`}>#{entry.player.skillRank}</span>}
      </span>
      <strong className="board-value">{formatScore(entry.points, game.scorePrecision ?? 1)} Points
        {entry.gameRank !== null && <span className="activity-game-rank" aria-label={`Game leaderboard position ${entry.gameRank} when accepted`}>#{entry.gameRank}</span>}
        {flag && <span className="run-integrity-label"> · {flag}</span>}
      </strong>
      <time dateTime={entry.acceptedAt}>{new Date(entry.acceptedAt).toLocaleString()}</time>
    </div>
    <div className="activity-game-summary">
      <a className="activity-game" href={`#game/${game.id}`}>{game.name} · {difficulty}</a>
      <span className="activity-category-icon text-ornament" aria-hidden="true" style={{ background: categoryAppearance[game.category].color, color: categoryAppearance[game.category].ink }}>{game.icon}{'\uFE0E'}</span>
    </div>
  </li>
}

export function HomeActivity() {
  const [result, setResult] = useState<ActivityResponse | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  useEffect(() => {
    let disposed = false
    let pending: AbortController | null = null
    const refresh = () => {
      if (pending || document.visibilityState === 'hidden') return
      const controller = new AbortController()
      pending = controller
      void api<ActivityResponse>('/api/v1/activity', { signal: controller.signal })
        .then(data => { if (!disposed) { setResult(data); setUnavailable(false) } })
        .catch(() => { if (!disposed) setUnavailable(true) })
        .finally(() => { if (pending === controller) pending = null })
    }
    refresh()
    const interval = window.setInterval(refresh, 60000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      disposed = true
      pending?.abort()
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  const panel = (title: string, entries: ActivityEntry[] | undefined, empty: string) => <section className="leaderboard-panel" aria-label={title}>
    <h2>{title}</h2>
    {unavailable && <p className="muted" role="status">Recent activity is unavailable.</p>}
    {!entries ? !unavailable && <p role="status">Loading recent activity…</p> : entries.length === 0 ? <p className="muted">{empty}</p>
      : <ol className="board-rows">{entries.map(entry => <ActivityRow key={entry.id} entry={entry} />)}</ol>}
  </section>
  return <div className="home-activity">
    {panel('Latest Runs', result?.runs, 'No completed online runs yet.')}
    {panel('Latest Records', result?.records, 'No online records yet.')}
  </div>
}
