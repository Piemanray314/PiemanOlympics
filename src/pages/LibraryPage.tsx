import { CategoryFilter, type CategorySelection } from '../components/CategoryFilter'
import { GameCard } from '../components/GameCard'
import { gameRegistry } from '../games/registry'
import { useEffect, useState } from 'react'
import { bestGameScore } from '../data/gameRecords.ts'
import { api } from '../data/account.ts'
import type { GamePercentile } from '../types/percentiles.ts'

export interface LibraryView { category: CategorySelection; search: string }

export function LibraryPage({ view, onChange }: { view: LibraryView; onChange: (view: LibraryView) => void }) {
  const [percentiles, setPercentiles] = useState<GamePercentile[]>([])
  useEffect(() => {
    const scores = gameRegistry.flatMap(game => {
      const score = game.scoringVersion === undefined ? null : bestGameScore(game.id, game.scoringVersion)
      return score === null || game.status !== 'available' ? [] : [{ gameId: game.id, score }]
    })
    if (!scores.length) return
    const controller = new AbortController()
    void api<{ percentiles: GamePercentile[] }>(`/api/v1/game-percentiles?scores=${encodeURIComponent(JSON.stringify(scores))}`, { signal: controller.signal })
      .then(value => { if (!controller.signal.aborted) setPercentiles(value.percentiles) })
      .catch(() => { /* Best scores remain usable when online comparisons are unavailable. */ })
    return () => controller.abort()
  }, [])
  const { category, search } = view
  const setCategory = (category: CategorySelection) => onChange({ ...view, category })
  const setSearch = (search: string) => onChange({ ...view, search })
  const query = search.trim().toLowerCase()
  const games = gameRegistry.filter((game) => (
    (category === 'all' || game.category === category)
    && `${game.name} ${game.description}`.toLowerCase().includes(query)
  ))

  return (
    <>
      <section className="library-section" aria-labelledby="library-title">
        <div className="section-heading">
          <div className="library-title-group">
            <h1 id="library-title">Game Library <span className="library-face" aria-hidden="true">୧(๑•̀ヮ•́)૭</span></h1>
            <p className="eyebrow"><span className="text-ornament" aria-hidden="true">↘</span> It’s time to flex or get flexed on <span className="text-ornament" aria-hidden="true">↙</span></p>
          </div>
          <p className="library-note">Find a skill. Have a little fun!<br />More games coming soon.</p>
        </div>
        <div className="library-search">
          <label htmlFor="game-search"><span aria-hidden="true">☆</span> Find a skill <span aria-hidden="true">☆</span></label>
          <div className="search-control">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6" /><path d="m15 15 5 5" /></svg>
            <input id="game-search" type="search" placeholder="Search skills…" value={search} onChange={(event) => setSearch(event.target.value)} />
            {search && <button type="button" onClick={() => setSearch('')} aria-label="Clear search">×</button>}
          </div>
        </div>
        <CategoryFilter value={category} onChange={setCategory} />
        <p className="result-count" role="status">{games.length} {games.length === 1 ? 'game' : 'games'}</p>
        <div className="game-grid">
          {games.map((game) => <GameCard key={game.id} game={game} percentile={percentiles.find(value => value.gameId === game.id)} />)}
        </div>
        {games.length === 0 && (
          <div className="empty-library">
            <span className="empty-face" aria-hidden="true">∠( ᐛ 」∠)＿</span>
            <h3>No games found. Let’s try again?</h3>
            <p>Try another name or a different category.</p>
            <button type="button" onClick={() => { onChange({ search: '', category: 'all' }) }}>Show all games</button>
          </div>
        )}
      </section>
    </>
  )
}
