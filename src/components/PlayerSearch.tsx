import { useEffect, useState } from 'react'
import { api } from '../data/account.ts'

interface SearchResult { id: string; username: string; accountNumber: string; avatarUrl: string | null }
export function PlayerSearch() {
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<{ query: string; players?: SearchResult[]; error?: string } | null>(null)
  const search = query.trim()
  useEffect(() => {
    if (search.length < 2) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      void api<{ players: SearchResult[] }>(`/api/v1/players?query=${encodeURIComponent(search)}`, { signal: controller.signal })
        .then(value => { if (!controller.signal.aborted) setResult({ query: search, players: value.players }) })
        .catch(error => { if (!controller.signal.aborted) setResult({ query: search, error: error instanceof Error ? error.message : 'Search is unavailable.' }) })
    }, 250)
    return () => { clearTimeout(timer); controller.abort() }
  }, [search])
  const current = result?.query === search ? result : null
  return <section className="player-search" aria-label="Find a player">
    <h2>Find a player</h2>
    <label>Username<input type="search" value={query} maxLength={32} onChange={event => setQuery(event.target.value)} placeholder="Search by site username" /></label>
    {search.length >= 2 && <div role="status">{!current ? 'Searching…' : current.error ?? (current.players?.length === 0 ? 'No matching players.' : '')}</div>}
    {search.length >= 2 && current?.players && <ul className="player-search-results">{current.players.map(player => <li key={player.id}>
      <a href={`#profile/${player.id}`}>{player.avatarUrl && <img src={player.avatarUrl} alt="" width="28" height="28" referrerPolicy="no-referrer" />}{player.username}<span>Player #{player.accountNumber}</span></a>
    </li>)}</ul>}
  </section>
}
