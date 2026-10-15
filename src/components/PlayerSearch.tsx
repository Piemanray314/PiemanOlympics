import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { api } from '../data/account.ts'
import { publicProfileHref } from '../types/profile.ts'

interface SearchResult { id: string; username: string; accountNumber: string; avatarUrl: string | null }
export function PlayerSearch() {
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<{ players?: SearchResult[]; error?: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  async function findPlayer(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const search = query.trim()
    if (search.length < 2) { setResult({ error: 'Use at least 2 username characters.' }); return }
    const request = new AbortController()
    controller.current = request
    setBusy(true)
    setResult(null)
    try {
      const value = await api<{ players: SearchResult[] }>(`/api/v1/players?query=${encodeURIComponent(search)}`, { signal: request.signal })
      if (!request.signal.aborted) setResult({ players: value.players })
    } catch (error) {
      if (!request.signal.aborted) setResult({ error: error instanceof Error ? error.message : 'Search is unavailable.' })
    } finally { if (!request.signal.aborted) setBusy(false) }
  }
  return <section className="player-search" aria-label="Find a Player">
    <h2>Find a Player</h2>
    <form className="profile-search-form" role="search" onSubmit={findPlayer}>
      <label>Username<input type="search" value={query} maxLength={32} onChange={event => setQuery(event.target.value)} placeholder="Search by site username" /></label>
      <button className="game-button board-square" type="submit" aria-label="Search players" disabled={busy}>⌕</button>
    </form>
    {(busy || result) && <div role="status">{busy ? 'Searching…' : result?.error ?? (result?.players?.length === 0 ? 'No matching players.' : '')}</div>}
    {result?.players && <ul className="player-search-results">{result.players.map(player => <li key={player.id}>
      <a href={publicProfileHref(player.accountNumber) ?? undefined}>{player.avatarUrl && <img src={player.avatarUrl} alt="" width="28" height="28" referrerPolicy="no-referrer" />}{player.username}<span>Player #{player.accountNumber}</span></a>
    </li>)}</ul>}
  </section>
}
