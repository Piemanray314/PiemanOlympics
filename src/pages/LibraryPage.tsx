import { CategoryFilter, type CategorySelection } from '../components/CategoryFilter'
import { GameCard } from '../components/GameCard'
import { gameRegistry } from '../games/registry'
import { useEffect, useMemo, useState } from 'react'
import { bestGameRecord } from '../data/gameRecords.ts'
import { useAccount } from '../components/accountContext.ts'
import { loadLibrarySummary } from '../data/librarySummary.ts'
import type { LibrarySummary } from '../types/library.ts'

export interface LibraryView { category: CategorySelection; search: string }

export function LibraryPage({ view, onChange }: { view: LibraryView; onChange: (view: LibraryView) => void }) {
  const { account } = useAccount()
  const [storageRevision, setStorageRevision] = useState(0)
  const [online, setOnline] = useState<{ key: string; value: LibrarySummary } | null>(null)
  const gamesForSummary = useMemo(() => {
    // A revision changes when records are written in another browser tab.
    void storageRevision
    return gameRegistry.flatMap(game => {
      if (game.status !== 'available' || game.scoringVersion === undefined || game.localOnly) return []
      const local = bestGameRecord(game.id, game.scoringVersion)
      return [{ gameId: game.id, scoringVersion: game.scoringVersion, best: local ? { score: local.score, difficultyId: local.difficultyId } : null }]
    })
  }, [storageRevision])
  const playerId = account.player?.id ?? null
  const statistics = account.player?.statistics
  const key = `${account.status}:${playerId}:${account.player?.status}:${statistics?.skillLevel}:${statistics?.extendedSkillLevel}:${statistics?.lifetimeGames}:${statistics?.lifetimePoints}:${JSON.stringify(gamesForSummary)}`
  const summary = online?.key === key ? online.value : null
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith('piemanolympics:records:')) setStorageRevision(value => value + 1)
    }
    window.addEventListener('storage', changed)
    return () => window.removeEventListener('storage', changed)
  }, [])
  useEffect(() => {
    if (account.status !== 'ready') return
    const controller = new AbortController()
    void loadLibrarySummary(gamesForSummary, playerId, controller.signal)
      .then(value => { if (!controller.signal.aborted) setOnline({ key, value }) })
      .catch(() => {
        // Discard cached account comparisons on failures or a changed server session.
        if (!controller.signal.aborted) setOnline(null)
      })
    return () => controller.abort()
  }, [account.status, gamesForSummary, playerId, key])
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
          {games.map((game) => <GameCard key={game.id} game={game}
            best={(summary?.bests ?? gamesForSummary).find(value => value.gameId === game.id)?.best ?? null}
            percentile={summary?.percentiles.find(value => value.gameId === game.id)} />)}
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
