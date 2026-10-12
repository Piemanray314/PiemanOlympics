import { useEffect, useState } from 'react'
import { api } from '../data/account.ts'
import type { BoardEntry, BoardResponse } from '../types/online.ts'
import { formatScore } from '../types/records.ts'
import { useAccount } from './accountContext.ts'
import { LeaderboardControls, LeaderboardRow } from './LeaderboardRows.tsx'

export function GlobalLeaderboard({ gameId, difficulty, version, refreshKey = '', focusId = '', focusRevision = 0 }: { gameId: string; difficulty: string; version: number; refreshKey?: string; focusId?: string; focusRevision?: number }) {
  const { account } = useAccount()
  const [period, setPeriod] = useState('all-time')
  const [page, setPage] = useState({ focus: '', period: 'all-time', cursor: '0' })
  const [result, setResult] = useState<{ key: string; board?: BoardResponse; error?: string } | null>(null)
  const focusKey = focusId ? `${focusId}:${focusRevision}` : ''
  const focused = page.focus !== focusKey || page.period !== period
  const cursor = focused ? '0' : page.cursor
  const key = `${gameId}:${difficulty}:${version}:${period}:${cursor}:${focused ? focusKey : ''}:${refreshKey}:${account.player?.id ?? ''}`
  useEffect(() => {
    const controller = new AbortController()
    const query = new URLSearchParams({ gameId, difficultyId: difficulty, scoringVersion: String(version), period, cursor, limit: '10' })
    if (focused && focusId) query.set('focus', focusId)
    void api<BoardResponse>(`/api/v1/leaderboards?${query}`, { signal: controller.signal })
      .then(board => { if (!controller.signal.aborted) setResult({ key, board }) })
      .catch(() => { if (!controller.signal.aborted) setResult({ key, error: 'Global leaderboards are unavailable. Local play and records remain available.' }) })
    return () => controller.abort()
  }, [gameId, difficulty, version, period, cursor, focused, focusId, key])
  const current = result?.key === key ? result : null
  const row = (entry: BoardEntry) => <LeaderboardRow key={entry.player.id} rank={entry.rank} id={entry.player.id} name={entry.player.displayName} avatar={entry.player.avatarUrl}
    skillRank={entry.player.skillRank} highlighted={entry.player.id === account.player?.id || entry.player.id === focusId}>
    <strong className="board-value">{formatScore(entry.points, current!.board!.precision)} Points{entry.tags.includes('impure') && <span className="run-integrity-label"> · Impure</span>}</strong>
    <time dateTime={entry.acceptedAt}>{new Date(entry.acceptedAt).toLocaleString()}</time>
  </LeaderboardRow>
  return <section className="leaderboard-panel" aria-label="Global leaderboard">
    <div className="game-board-heading"><h2>Global Leaderboard</h2>
      <label>Time period<select value={period} onChange={event => setPeriod(event.target.value)}>
        <option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option><option value="all-time">All Time</option>
      </select></label>
    </div>
    <p className="leaderboard-note">One best eligible score per player · UTC periods</p>
    {!current ? <p role="status">Loading global scores…</p> : current.error ? <p role="status">{current.error}</p>
      : current.board && <>
        {focused && focusId && current.board.focusRank === null && <p className="muted">This player has no eligible score for these filters.</p>}
        {current.board.entries.length === 0 ? <p>No eligible submissions yet.</p> : <ol className="board-rows">{current.board.entries.map(row)}</ol>}
        {current.board.ownEntry && <ol className="board-rows board-own-row" aria-label="Your ranking">{row(current.board.ownEntry)}</ol>}
      </>}
    <LeaderboardControls label="Global" previous={current?.board?.previousCursor} next={current?.board?.nextCursor}
      onPrevious={() => setPage({ focus: focusKey, period, cursor: current!.board!.previousCursor! })} onNext={() => setPage({ focus: focusKey, period, cursor: current!.board!.nextCursor! })} />
  </section>
}
