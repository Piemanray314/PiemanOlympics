import { useEffect, useState } from 'react'
import { api } from '../data/account.ts'
import type { PlayerRankingResponse } from '../types/online.ts'

export function PlayerRankings() {
  const [metric, setMetric] = useState('skill')
  const [cursor, setCursor] = useState('0')
  const [result, setResult] = useState<{ key: string; data?: PlayerRankingResponse; error?: string } | null>(null)
  const key = `${metric}:${cursor}`
  useEffect(() => {
    const controller = new AbortController()
    void api<PlayerRankingResponse>(`/api/v1/player-rankings?metric=${metric}&cursor=${cursor}`, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setResult({ key, data }) })
      .catch(() => { if (!controller.signal.aborted) setResult({ key, error: 'Player rankings are unavailable.' }) })
    return () => controller.abort()
  }, [metric, cursor, key])
  const current = result?.key === key ? result : null
  return <section className="leaderboard-panel" aria-label="Global player rankings">
    <h2>Global Player Rankings</h2>
    <label>Statistic<select value={metric} onChange={event => { setMetric(event.target.value); setCursor('0') }}>
      <option value="skill">Skill Level</option><option value="extended">Extended Skill Level</option><option value="games">Lifetime Games</option>
    </select></label>
    {!current ? <p role="status">Loading player rankings…</p> : current.error ? <p role="status">{current.error}</p> : current.data && <>
      {current.data.entries.length === 0 ? <p>No eligible players yet.</p> : <ol className="personal-rankings" start={current.data.entries[0].rank}>
        {current.data.entries.map(entry => <li key={entry.player.id}>
          <a className="leaderboard-player" href={`#profile/${entry.player.id}`}>
            {entry.player.avatarUrl && <img src={entry.player.avatarUrl} alt="" width="28" height="28" referrerPolicy="no-referrer" />}{entry.player.username}
          </a><strong>{entry.value}</strong>
        </li>)}
      </ol>}
      <div className="online-pagination">{cursor !== '0' && <button className="game-button" onClick={() => setCursor('0')}>First page</button>}
        {current.data.nextCursor && <button className="game-button" onClick={() => setCursor(current.data!.nextCursor!)}>Next page</button>}
      </div>
    </>}
  </section>
}
