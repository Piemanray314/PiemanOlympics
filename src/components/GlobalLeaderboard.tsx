import { useEffect, useState } from 'react'
import { api } from '../data/account.ts'
import type { BoardResponse } from '../types/online.ts'
import { formatScore } from '../types/records.ts'

export function GlobalLeaderboard({ gameId, difficulty, version, refreshKey = '' }: { gameId: string; difficulty: string; version: number; refreshKey?: string }) {
  const [period, setPeriod] = useState('all-time')
  const [cursor, setCursor] = useState('0')
  const [result, setResult] = useState<{ key: string; board?: BoardResponse; error?: string } | null>(null)
  const key = `${gameId}:${difficulty}:${version}:${period}:${cursor}:${refreshKey}`
  useEffect(() => {
    const controller = new AbortController()
    const query = new URLSearchParams({ gameId, difficultyId: difficulty, scoringVersion: String(version), period, cursor })
    void api<BoardResponse>(`/api/v1/leaderboards?${query}`, { signal: controller.signal })
      .then(board => { if (!controller.signal.aborted) setResult({ key, board }) })
      .catch(() => { if (!controller.signal.aborted) setResult({ key, error: 'Global leaderboards are unavailable. Local play and records remain available.' }) })
    return () => controller.abort()
  }, [gameId, difficulty, version, period, cursor, key])
  const current = result?.key === key ? result : null
  return <section className="leaderboard-panel" aria-label="Global leaderboard">
    <h2>Global Leaderboard</h2>
    <label>Time period<select value={period} onChange={event => {
      setPeriod(event.target.value)
      setCursor('0')
    }}>
      <option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option><option value="all-time">All Time</option>
    </select></label>
    <p className="leaderboard-note">One best eligible score per player · UTC periods</p>
    {!current ? <p role="status">Loading global scores…</p> : current.error ? <p role="status">{current.error}</p>
      : current.board && <>
        {current.board.entries.length === 0 ? <p>No eligible submissions yet.</p> : <ol className="personal-rankings" start={current.board.entries[0].rank}>
          {current.board.entries.map(entry => <li key={entry.player.id}>
            <a className="leaderboard-player" href={`#profile/${entry.player.id}`}>
              {entry.player.avatarUrl && <img src={entry.player.avatarUrl} alt="" width="28" height="28" referrerPolicy="no-referrer" loading="lazy" />}<span>{entry.player.displayName}</span>
              {entry.player.skillRank !== null && <span className="overall-skill-rank" aria-label={`Global Skill Level rank ${entry.player.skillRank}`} title="Global Skill Level rank">#{entry.player.skillRank}</span>}
            </a>
            <strong>{formatScore(entry.points, current.board!.precision)} Points{entry.tags.includes('impure') && <span className="run-integrity-label"> · Impure</span>}</strong>
            <time dateTime={entry.acceptedAt}>{new Date(entry.acceptedAt).toLocaleString()}</time>
          </li>)}
        </ol>}
        <div className="online-pagination">{cursor !== '0' && <button className="game-button" onClick={() => setCursor('0')}>First page</button>}
          {current.board.nextCursor && <button className="game-button" onClick={() => setCursor(current.board!.nextCursor!)}>Next page</button>}</div>
      </>}
  </section>
}
