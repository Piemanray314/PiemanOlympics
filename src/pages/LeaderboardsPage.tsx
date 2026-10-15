import { useEffect, useRef, useState } from 'react'
import { GlobalLeaderboard } from '../components/GlobalLeaderboard.tsx'
import { gameRegistry } from '../games/registry.ts'
import { PlayerRankings } from '../components/PlayerRankings.tsx'
import { api } from '../data/account.ts'
import type { FormEvent } from 'react'

const playable = gameRegistry.filter(game => game.status === 'available' && !game.localOnly)
function linkedBoard() {
  const query = new URLSearchParams(window.location.hash.split('?')[1] ?? '')
  const game = playable.find(value => value.id === query.get('gameId')) ?? playable[0]
  const difficulty = query.get('difficultyId') ?? 'normal'
  // This page displays current competitive versions only.
  return { gameId: game.id, difficulty: ['normal', 'hard', 'pieman'].includes(difficulty) ? difficulty : 'normal' }
}
export function LeaderboardsPage() {
  const [gameId, setGameId] = useState(() => linkedBoard().gameId)
  const [difficulty, setDifficulty] = useState(() => linkedBoard().difficulty)
  const [query, setQuery] = useState('')
  const [focus, setFocus] = useState<{ id: string; username: string; revision: number } | null>(null)
  const [search, setSearch] = useState({ busy: false, message: '' })
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  const game = playable.find(value => value.id === gameId)!
  async function findPlayer(event: FormEvent) {
    event.preventDefault()
    if (search.busy) return
    if (!query.trim()) { setFocus(null); setSearch({ busy: false, message: '' }); return }
    const request = new AbortController()
    controller.current = request
    setSearch({ busy: true, message: '' })
    try {
      const data = await api<{ players: { id: string; username: string }[] }>(`/api/v1/players?${new URLSearchParams({ query: query.trim(), exact: 'true' })}`, { signal: request.signal })
      if (request.signal.aborted) return
      const player = data.players[0]
      if (player) {
        setFocus(previous => ({ ...player, revision: (previous?.revision ?? 0) + 1 }))
        setSearch({ busy: false, message: `Showing rankings for ${player.username}.` })
      } else setSearch({ busy: false, message: 'No player found with that username.' })
    } catch { if (!request.signal.aborted) setSearch({ busy: false, message: 'Player search is unavailable. Use 2–32 username characters.' }) }
  }
  return <section className="page-intro online-page leaderboards-page">
    <header className="leaderboards-heading"><h1>Leaderboards</h1><p className="muted">Not all scores can be validated. Be weary of clankers...</p></header>
    <form className="board-search" role="search" onSubmit={findPlayer}>
      <label className="visually-hidden" htmlFor="board-player-search">Find a Player</label>
      <input id="board-player-search" type="search" placeholder="Find a Player" value={query} onChange={event => setQuery(event.target.value)} maxLength={32} />
      <button className="game-button board-square" type="submit" aria-label="Find player rankings" disabled={search.busy}>⌕</button>
    </form>
    {search.message && <p className="board-search-status" role="status">{search.message}</p>}
    <div className="common-boards">
      <PlayerRankings metric="skill" label="Points" focusId={focus?.id} focusRevision={focus?.revision} />
      <PlayerRankings metric="level" label="Level" focusId={focus?.id} focusRevision={focus?.revision} />
      <PlayerRankings metric="extended" label="Extended Points" focusId={focus?.id} focusRevision={focus?.revision} />
      <PlayerRankings metric="games" label="Total Games" focusId={focus?.id} focusRevision={focus?.revision} />
    </div>
    <section className="game-boards" aria-label="Game leaderboards">
      <div className="game-board-filters">
        <label>Game<select value={gameId} onChange={event => setGameId(event.target.value)}>{playable.map(value => <option value={value.id} key={value.id}>{value.name}</option>)}</select></label>
        <label>Difficulty<select value={difficulty} onChange={event => setDifficulty(event.target.value)}><option value="normal">Normal</option><option value="hard">Hard</option><option value="pieman">Pieman</option></select></label>
      </div>
      <GlobalLeaderboard key={`${gameId}:${difficulty}`} gameId={gameId} difficulty={difficulty} version={game.scoringVersion!} title="Game-Specific Leaderboard" focusId={focus?.id} focusRevision={focus?.revision} />
    </section>
  </section>
}
