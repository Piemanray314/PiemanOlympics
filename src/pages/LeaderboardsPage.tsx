import { useState } from 'react'
import { GlobalLeaderboard } from '../components/GlobalLeaderboard.tsx'
import { gameRegistry } from '../games/registry.ts'
import { PlayerRankings } from '../components/PlayerRankings.tsx'
import { PlayerSearch } from '../components/PlayerSearch.tsx'

const playable = gameRegistry.filter(game => game.status === 'available')
export function LeaderboardsPage() {
  const [gameId, setGameId] = useState(playable[0].id)
  const [difficulty, setDifficulty] = useState('normal')
  const [view, setView] = useState('games')
  const game = playable.find(value => value.id === gameId)!
  return <section className="page-intro online-page">
    <h1>Leaderboards</h1>
    <div className="online-actions" aria-label="Leaderboard view"><button className="game-button" aria-pressed={view === 'games'} onClick={() => setView('games')}>Game scores</button>
      <button className="game-button" aria-pressed={view === 'players'} onClick={() => setView('players')}>Player rankings</button></div>
    {view === 'players' ? <PlayerRankings /> : <>
    <label>Game<select value={gameId} onChange={event => setGameId(event.target.value)}>{playable.map(value => <option value={value.id} key={value.id}>{value.name}</option>)}</select></label>
    <label>Difficulty<select value={difficulty} onChange={event => setDifficulty(event.target.value)}><option value="normal">Normal</option><option value="hard">Hard</option><option value="pieman">Pieman</option></select></label>
    <GlobalLeaderboard key={`${gameId}:${difficulty}`} gameId={gameId} difficulty={difficulty} version={game.scoringVersion!} />
    </>}
    <p className="muted">Not all scores can be validated. Be weary of clankers...</p>
    <PlayerSearch />
  </section>
}
