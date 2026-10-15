import { useEffect, useState } from 'react'
import { api } from '../data/account.ts'
import { gameBoardIdentity, pageForBoard } from '../data/boardPagination.ts'
import type { BoardEntry, BoardResponse } from '../types/online.ts'
import { formatScore } from '../types/records.ts'
import { displayFlag } from '../data/runFlags.ts'
import { useAccount } from './accountContext.ts'
import { LeaderboardControls, LeaderboardRow } from './LeaderboardRows.tsx'
import { LeaderboardCopyButton } from './LeaderboardCopyButton.tsx'

const scopes = ['Global', 'Friends', 'Team'] as const
export function GlobalLeaderboard({ gameId, difficulty, version, title = 'Global Leaderboard', focusId = '', focusRevision = 0 }: { gameId: string; difficulty: string; version: number; title?: string; focusId?: string; focusRevision?: number }) {
  const { account } = useAccount()
  const moderator = !!account.player?.moderator && account.player.status === 'active'
  const [period, setPeriod] = useState('all-time')
  const [page, setPage] = useState({ identity: '', cursor: '0', focused: true })
  const [refresh, setRefresh] = useState(0)
  const [scope, setScope] = useState(0)
  const [result, setResult] = useState<{ key: string; board?: BoardResponse; error?: string } | null>(null)
  const focusKey = focusId ? `${focusId}:${focusRevision}` : ''
  const identity = gameBoardIdentity(gameId, difficulty, version, period, scope, account.player?.id ?? '', focusKey)
  const currentPage = pageForBoard(page, identity)
  if (currentPage !== page) setPage(currentPage)
  const { focused, cursor } = currentPage
  const key = `${gameId}:${difficulty}:${version}:${period}:${cursor}:${focused ? focusKey : ''}:${refresh}:${account.player?.id ?? ''}:${moderator}`
  useEffect(() => {
    if (scope !== 0) return
    const controller = new AbortController()
    const query = new URLSearchParams({ gameId, difficultyId: difficulty, scoringVersion: String(version), period, cursor, limit: '10' })
    if (focused && focusId) query.set('focus', focusId)
    void api<BoardResponse>(`/api/v1/leaderboards?${query}`, { signal: controller.signal })
      .then(board => { if (!controller.signal.aborted) setResult({ key, board }) })
      .catch(() => { if (!controller.signal.aborted) setResult({ key, error: 'Global leaderboards are unavailable. Local play and records remain available.' }) })
    return () => controller.abort()
  }, [gameId, difficulty, version, period, cursor, focused, focusId, key, scope])
  const current = result?.key === key ? result : null
  const row = (entry: BoardEntry) => <LeaderboardRow key={entry.player.id} rank={entry.rank} accountNumber={entry.player.accountNumber} name={entry.player.displayName} avatar={entry.player.avatarUrl}
    skillRank={entry.player.skillRank} highlighted={entry.player.id === account.player?.id || entry.player.id === focusId}>
    <strong className="board-value">{formatScore(entry.points, current!.board!.precision)} Points{displayFlag(entry.tags) && <span className="run-integrity-label"> : {displayFlag(entry.tags)}</span>}</strong>
    <div className="board-submission-actions"><time dateTime={entry.acceptedAt}>{new Date(entry.acceptedAt).toLocaleString()}</time>
      {moderator && entry.submissionId && <LeaderboardCopyButton key={entry.submissionId} id={entry.submissionId} />}</div>
  </LeaderboardRow>
  return <section className="leaderboard-panel" aria-label={title}>
    <div className="game-board-heading"><h2>{title}</h2>
      <div className="board-period-controls"><label>Time period<select value={period} onChange={event => setPeriod(event.target.value)}>
        <option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option><option value="all-time">All Time</option>
      </select></label><button type="button" className="game-button board-square" aria-label="Refresh leaderboard" title="Refresh leaderboard" disabled={scope !== 0} onClick={() => setRefresh(value => value + 1)}>↻</button></div>
    </div>
    <p className="leaderboard-note">One best eligible score per player - UTC periods</p>
    {scope !== 0 ? <p className="board-unavailable" role="status">{scopes[scope]} leaderboards are not available yet.</p> : !current ? <p role="status">Loading global scores…</p> : current.error ? <p role="status">{current.error}</p>
      : current.board && <>
        {focused && focusId && current.board.focusRank === null && <p className="muted">This player has no eligible score for these filters.</p>}
        {current.board.entries.length === 0 ? <p>No eligible submissions yet.</p> : <ol className="board-rows">{current.board.entries.map(row)}</ol>}
        {current.board.ownEntry && <ol className="board-rows board-own-row" aria-label="Your ranking">{row(current.board.ownEntry)}</ol>}
      </>}
    <LeaderboardControls label={scopes[scope]} previous={scope === 0 ? current?.board?.previousCursor : null} next={scope === 0 ? current?.board?.nextCursor : null}
      onPrevious={() => setPage({ identity, focused: false, cursor: current!.board!.previousCursor! })} onNext={() => setPage({ identity, focused: false, cursor: current!.board!.nextCursor! })}
      onScope={() => setScope(value => (value + 1) % scopes.length)} />
  </section>
}
