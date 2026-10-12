import { useEffect, useState } from 'react'
import { api } from '../data/account.ts'
import { useAccount } from './accountContext.ts'

interface Review { id: string; player_id: string; display_name: string; points: number; accepted_at: number; game_id: string; difficulty_id: string; review_status: string; moderation_flag: string | null; record_json: string; investigation_hold: number; details_pruned_at: number | null }
export function ModerationPanel() {
  const { store } = useAccount()
  const [status, setStatus] = useState('pending-review')
  const [cursor, setCursor] = useState('0')
  const [version, setVersion] = useState(0)
  const [reason, setReason] = useState('')
  const [targetPlayer, setTargetPlayer] = useState('')
  const [result, setResult] = useState<{ key: string; submissions: Review[]; nextCursor: string | null } | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const key = `${status}:${cursor}:${version}`
  useEffect(() => {
    const controller = new AbortController()
    void api<{ submissions: Review[]; nextCursor: string | null }>(`/api/v1/admin/submissions?status=${status}&cursor=${cursor}`, { signal: controller.signal })
      .then(value => { if (!controller.signal.aborted) setResult({ ...value, key }) })
      .catch(() => { if (!controller.signal.aborted) setMessage('Could not load moderation records. Reauthenticate if necessary.') })
    return () => controller.abort()
  }, [status, cursor, key])
  async function act(path: string, id: string, action: string) {
    setBusy(true)
    try {
      await store.write(path, 'POST', { id, action, reason })
      await store.refresh()
      setMessage('Moderation updated.')
      setVersion(value => value + 1)
    }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Moderation failed.') }
    finally { setBusy(false) }
  }
  return <section className="moderation-panel">
    <h2>Moderation</h2>
    <label>Review status<select value={status} onChange={event => {
      setStatus(event.target.value)
      setCursor('0')
    }}><option value="pending-review">Pending review</option><option value="accepted">Accepted</option><option value="rejected">Rejected</option><option value="hidden">Hidden</option></select></label>
    <label>Reason<input value={reason} maxLength={300} onChange={event => setReason(event.target.value)} /></label>
    {message && <p role="status">{message}</p>}
    {result?.key === key && result.submissions.map(row => <article className="moderation-record" key={row.id}>
      <p><strong>{row.display_name} · {row.points} Points</strong><br />{row.game_id} · {row.difficulty_id} · {new Date(row.accepted_at).toLocaleString()}<br />{row.moderation_flag && `Internal flag: ${row.moderation_flag}`}</p>
      <details><summary>Run information{row.details_pruned_at && ' (compact record)'}</summary><pre>{JSON.stringify(JSON.parse(row.record_json), null, 2)}</pre></details>
      {row.investigation_hold === 1 && <p>Investigation hold: details will not be pruned.</p>}
      <div className="online-actions">{(status === 'accepted' ? ['hide'] : status === 'pending-review' ? ['approve', 'reject'] : ['reinstate']).map(action =>
        <button className="game-button" key={action} disabled={busy || !reason.trim()} onClick={() => void act('/api/v1/admin/submissions', row.id, action)}>{action}</button>)}
        <button className="game-button" onClick={() => setTargetPlayer(row.player_id)}>Select player</button></div>
      <button className="game-button" disabled={busy || !reason.trim()} onClick={() => void act('/api/v1/admin/submissions', row.id, row.investigation_hold ? 'release-details' : 'hold-details')}>{row.investigation_hold ? 'Release detail hold' : 'Hold details for investigation'}</button>
    </article>)}
    {result?.key === key && result.submissions.length === 0 && <p>No submissions in this status.</p>}
    {result?.key === key && result.nextCursor && <button className="game-button" onClick={() => setCursor(result.nextCursor!)}>Next page</button>}
    {cursor !== '0' && <button className="game-button" onClick={() => setCursor('0')}>First page</button>}
    <label>Player ID<input value={targetPlayer} onChange={event => setTargetPlayer(event.target.value)} /></label>
    <div className="online-actions">{['suspend', 'reinstate', 'suppress-profile', 'restore-profile'].map(action => <button className="game-button" key={action} disabled={busy || !reason.trim() || !targetPlayer} onClick={() => void act('/api/v1/admin/players', targetPlayer, action)}>{action}</button>)}</div>
  </section>
}
