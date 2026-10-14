import { useEffect, useState } from 'react'
import { api } from '../data/account.ts'
import { pageForBoard } from '../data/boardPagination.ts'
import type { PlayerRankingEntry, PlayerRankingResponse } from '../types/online.ts'
import { useAccount } from './accountContext.ts'
import { LeaderboardControls, LeaderboardRow } from './LeaderboardRows.tsx'

const scopes = ['Global', 'Friends', 'Team'] as const
export function PlayerRankings({ metric, label, focusId = '', focusRevision = 0 }: { metric: string; label: string; focusId?: string; focusRevision?: number }) {
  const { account } = useAccount()
  const [page, setPage] = useState({ identity: '', cursor: '0', focused: true })
  const [scope, setScope] = useState(0)
  const [result, setResult] = useState<{ key: string; data?: PlayerRankingResponse; error?: string } | null>(null)
  const focusKey = focusId ? `${focusId}:${focusRevision}` : ''
  const identity = JSON.stringify([metric, scope, account.player?.id ?? '', focusKey])
  const currentPage = pageForBoard(page, identity)
  if (currentPage !== page) setPage(currentPage)
  const { focused, cursor } = currentPage
  const key = `${metric}:${cursor}:${focused ? focusKey : ''}:${account.player?.id ?? ''}`
  useEffect(() => {
    if (scope !== 0) return
    const controller = new AbortController()
    const query = new URLSearchParams({ metric, cursor, limit: '10' })
    if (focused && focusId) query.set('focus', focusId)
    void api<PlayerRankingResponse>(`/api/v1/player-rankings?${query}`, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setResult({ key, data }) })
      .catch(() => { if (!controller.signal.aborted) setResult({ key, error: 'Player rankings are unavailable.' }) })
    return () => controller.abort()
  }, [metric, cursor, focused, focusId, key, scope])
  const current = result?.key === key ? result : null
  const row = (entry: PlayerRankingEntry) => <LeaderboardRow key={entry.player.id} rank={entry.rank} accountNumber={entry.player.accountNumber} name={entry.player.username} avatar={entry.player.avatarUrl}
    highlighted={entry.player.id === account.player?.id || entry.player.id === focusId}>
    <strong className="board-value">{metric === 'level' ? `Level ${entry.value}` : `${entry.value} ${metric === 'games' ? entry.value === '1' ? 'Game' : 'Games' : 'Points'}`}</strong>
  </LeaderboardRow>
  return <section className="leaderboard-panel common-board" aria-label={`${label} leaderboard`}>
    <h2>{label}</h2>
    {scope !== 0 ? <p className="board-unavailable" role="status">{scopes[scope]} leaderboards are not available yet.</p>
      : !current ? <p role="status">Loading player rankings…</p> : current.error ? <p role="status">{current.error}</p> : current.data && <>
        {focused && focusId && current.data.focusRank === null && <p className="muted">This player has no eligible online runs.</p>}
        {current.data.entries.length === 0 ? <p>No eligible players yet.</p> : <ol className="board-rows">{current.data.entries.map(row)}</ol>}
        {current.data.ownEntry && <ol className="board-rows board-own-row" aria-label="Your ranking">{row(current.data.ownEntry)}</ol>}
      </>}
    <LeaderboardControls label={scopes[scope]} previous={scope === 0 ? current?.data?.previousCursor : null} next={scope === 0 ? current?.data?.nextCursor : null}
      onPrevious={() => setPage({ identity, focused: false, cursor: current!.data!.previousCursor! })} onNext={() => setPage({ identity, focused: false, cursor: current!.data!.nextCursor! })}
      onScope={() => setScope(value => (value + 1) % scopes.length)} />
  </section>
}
