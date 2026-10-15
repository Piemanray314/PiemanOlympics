import { useEffect, useRef, useState } from 'react'
import { api } from '../data/account.ts'
import { useAccount } from './accountContext.ts'
import { flagNames } from '../data/runFlags.ts'
import type { RunFlag } from '../data/runFlags.ts'
import { gameRegistry } from '../games/registry.ts'
import { formatScore } from '../types/records.ts'
import { publicProfileHref } from '../types/profile.ts'

interface Review { evidence_position_error?: number | null; evidence_perfect?: number | null; id: string; player_id: string; account_number: string; display_name: string; points: number; accepted_at: number; game_id: string; difficulty_id: string; scoring_version: number; review_status: string; moderation_flag: string | null; run_flags: string; impure: number; flags_cleared: number; record_json: string; investigation_hold: number; details_pruned_at: number | null }
interface RejectedAttempt { id: string; target_player_id: string; display_name: string | null; reason: string; created_at: number }
export function ModerationPanel() {
  const { store, account } = useAccount()
  const [status, setStatus] = useState('accepted')
  const [flag, setFlag] = useState('any')
  const [game, setGame] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [submissionId, setSubmissionId] = useState('')
  const [attempts, setAttempts] = useState<{ key: string; rows: RejectedAttempt[] } | null>(null)
  const [cursor, setCursor] = useState('0')
  const [version, setVersion] = useState(0)
  const [reason, setReason] = useState('')
  const [targetPlayer, setTargetPlayer] = useState('')
  const [confirm, setConfirm] = useState<string | null>(null)
  const [result, setResult] = useState<{ key: string; submissions: Review[]; nextCursor: string | null; failed?: boolean } | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const actionController = useRef<AbortController | null>(null)
  const acting = useRef(false)
  const key = `${account.player?.id}:${status}:${flag}:${game}:${cursor}:${version}:${submissionId}`
  useEffect(() => {
    const controller = new AbortController()
    const query = new URLSearchParams(submissionId ? { submissionId } : { status, flag, gameId: game, cursor })
    void api<{ submissions: Review[]; nextCursor: string | null }>(`/api/v1/admin/submissions?${query}`, { signal: controller.signal })
      .then(value => { if (!controller.signal.aborted) setResult({ ...value, key }) })
      .catch(error => {
        if (!controller.signal.aborted) {
          setResult({ key, submissions: [], nextCursor: null, failed: true })
          setMessage(error instanceof Error ? error.message : 'Could not load moderation records.')
        }
      })
    void api<{ attempts: RejectedAttempt[] }>('/api/v1/admin/run-attempts', { signal: controller.signal })
      .then(value => { if (!controller.signal.aborted) setAttempts({ key, rows: value.attempts }) })
      .catch(() => { if (!controller.signal.aborted) setMessage('Could not load rejected score attempts.') })
    return () => controller.abort()
  }, [status, flag, game, cursor, key, submissionId])
  useEffect(() => () => actionController.current?.abort(), [])
  async function reauthenticate() {
    if (acting.current) return
    acting.current = true
    const controller = new AbortController()
    actionController.current = controller
    setBusy(true)
    setMessage('')
    try { await store.login('reauth', controller.signal) }
    catch (error) { if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : 'Reauthentication failed.') }
    finally { acting.current = false; if (!controller.signal.aborted) setBusy(false) }
  }
  async function act(path: string, id: string, action: string) {
    if (acting.current || !reason.trim()) return
    acting.current = true
    const controller = new AbortController()
    actionController.current = controller
    setBusy(true)
    setMessage('')
    try {
      await store.write(path, 'POST', { id, action, reason, ...(action === 'delete-score' ? { confirm: 'delete-score' } : {}) }, controller.signal)
      if (controller.signal.aborted) return
      setConfirm(null)
      setVersion(value => value + 1)
      setMessage(action === 'delete-score' ? 'Score deleted from online rankings and totals. The original record is retained for review.' : action === 'mark-clean' ? 'Marked clean. Tags removed; the original evidence is retained.' : 'Moderation updated.')
      await store.refresh(controller.signal)
    }
    catch (error) { if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : 'Moderation failed.') }
    finally { acting.current = false; if (!controller.signal.aborted) setBusy(false) }
  }
  function filter(change: () => void) { change(); setCursor('0'); setConfirm(null); setMessage('') }
  const validReason = reason.trim().length > 0
  return <div className="moderation-panel">
    <p>Review flagged runs, remove scores from online rankings, or mark their tags clean. Browser records are independent. Every change requires a reason and is audited.</p>
    <form onSubmit={event => { event.preventDefault(); filter(() => setSubmissionId(searchInput.trim())) }} aria-label="Search moderation by submission ID">
      <label>Submission ID<input type="search" value={searchInput} maxLength={64} disabled={busy} onChange={event => setSearchInput(event.target.value)} placeholder="Paste a submission ID" aria-describedby="moderation-search-help" /></label>
      <div className="online-actions"><button type="submit" className="game-button" disabled={busy || !searchInput.trim()}>Search</button>
        <button type="button" className="game-button" disabled={busy || (!searchInput && !submissionId)} onClick={() => filter(() => { setSearchInput(''); setSubmissionId('') })}>Clear search</button></div>
      <p id="moderation-search-help" className="moderation-tags">Search by full submission ID across all games, flags and review statuses, including runs marked clean or deleted.</p>
    </form>
    <div className="moderation-filters">
      <label>Review status<select disabled={busy || !!submissionId} value={status} onChange={event => filter(() => setStatus(event.target.value))}>
        <option value="accepted">Accepted</option><option value="pending-review">Pending review</option><option value="rejected">Deleted / rejected</option><option value="hidden">Hidden</option><option value="all">All statuses</option>
      </select></label>
      <label>Flags<select disabled={busy || !!submissionId} value={flag} onChange={event => filter(() => setFlag(event.target.value))}>
        <option value="any">Any flagged run</option><option value="impure">Impure</option><option value="suspicious">Suspicious</option><option value="likely-cheated">Likely Cheated</option><option value="all">All runs, including clean</option>
      </select></label>
      <label>Game<select disabled={busy || !!submissionId} value={game} onChange={event => filter(() => setGame(event.target.value))}>
        <option value="">All games</option>{gameRegistry.filter(game => game.status === 'available' && !game.localOnly).map(game => <option key={game.id} value={game.id}>{game.category} — {game.name}</option>)}
      </select></label>
    </div>
    <label>Reason for change<input value={reason} maxLength={300} disabled={busy} onChange={event => setReason(event.target.value)} placeholder="Why is this action appropriate?" /></label>
    <div className="online-actions"><button type="button" className="game-button" disabled={busy} onClick={() => { setConfirm(null); setVersion(value => value + 1); setMessage('') }}>Refresh</button>
      <button type="button" className="game-button" disabled={busy || !account.discordConfigured} onClick={() => void reauthenticate()}>Reauthenticate with Discord</button></div>
    {message && <p role="status">{message}</p>}
    {result?.key !== key && <p role="status">Loading runs…</p>}
    {result?.key === key && result.submissions.map(row => {
      const game = gameRegistry.find(game => game.id === row.game_id)
      const originalFlags = [...new Set([...(JSON.parse(row.run_flags) as RunFlag[]), ...(row.impure ? ['impure' as const] : [])])]
      const score = formatScore(row.points, game?.scorePrecision ?? 1)
      return <article className="moderation-record" key={row.id}>
        <SubmissionId id={row.id} />
        <p><a href={publicProfileHref(row.account_number) ?? undefined}><strong>{row.display_name}</strong></a> - <strong>{score} Points</strong><br />{game ? `${game.category} — ${game.name}` : row.game_id} · {row.difficulty_id} - Version {row.scoring_version}<br />{new Date(row.accepted_at).toLocaleString()} - {row.review_status}</p>
        <p className="moderation-tags">{row.flags_cleared ? 'Marked clean - tags removed' : originalFlags.length ? originalFlags.map(flag => flagNames[flag]).join(' : ') : 'No tags'}{!row.flags_cleared && row.moderation_flag && ` : Internal flag: ${row.moderation_flag}`}</p>
        <details><summary>Run information{row.details_pruned_at && ' (compact record)'}</summary><pre>{JSON.stringify({ submissionId: row.id, ...JSON.parse(row.record_json), originalFlags, retainedEvidence: { positionError: row.evidence_position_error, perfect: row.evidence_perfect }, internalFlag: row.moderation_flag, tagsCleared: !!row.flags_cleared }, null, 2)}</pre></details>
        {row.investigation_hold === 1 && <p>Investigation hold: details will not be pruned.</p>}
        <div className="online-actions">
          {row.review_status !== 'rejected' && <button type="button" className="game-button" disabled={busy} onClick={() => setConfirm(row.id)}>Delete score…</button>}
          {row.review_status === 'pending-review' && <button type="button" className="game-button" disabled={busy || !validReason} onClick={() => void act('/api/v1/admin/submissions', row.id, 'approve')}>Approve score</button>}
          {['rejected', 'hidden'].includes(row.review_status) && <button type="button" className="game-button" disabled={busy || !validReason} onClick={() => void act('/api/v1/admin/submissions', row.id, 'reinstate')}>Restore score</button>}
          {(originalFlags.length > 0 || row.moderation_flag) && <button type="button" className="game-button" disabled={busy || !validReason} onClick={() => void act('/api/v1/admin/submissions', row.id, row.flags_cleared ? 'restore-flags' : 'mark-clean')}>{row.flags_cleared ? 'Restore tags' : 'Mark clean'}</button>}
          <button type="button" className="game-button" disabled={busy} onClick={() => setTargetPlayer(row.player_id)}>Select player</button>
        </div>
        {confirm === row.id && <div className="moderation-confirm" role="group" aria-label="Confirm score deletion">
          <p>Delete {row.display_name}’s {score}-point {game?.name ?? row.game_id} ({row.difficulty_id}) score from online rankings and totals? The original record is retained and can be restored.</p>
          <div className="online-actions"><button type="button" className="game-button" autoFocus disabled={busy || !validReason} onClick={() => void act('/api/v1/admin/submissions', row.id, 'delete-score')}>Confirm score deletion</button><button type="button" className="game-button" disabled={busy} onClick={() => setConfirm(null)}>Cancel</button></div>
          {!validReason && <p>Enter a reason above to confirm.</p>}
        </div>}
        <button type="button" className="game-button" disabled={busy || !validReason} onClick={() => void act('/api/v1/admin/submissions', row.id, row.investigation_hold ? 'release-details' : 'hold-details')}>{row.investigation_hold ? 'Release detail hold' : 'Hold details for investigation'}</button>
      </article>
    })}
    {result?.key === key && !result.failed && result.submissions.length === 0 && <p>{submissionId ? 'No run found with that submission ID.' : 'No runs match these filters.'}</p>}
    <div className="online-actions">
      {result?.key === key && result.nextCursor && <button type="button" className="game-button" disabled={busy} onClick={() => { setCursor(result.nextCursor!); setConfirm(null) }}>Next page</button>}
      {cursor !== '0' && <button type="button" className="game-button" disabled={busy} onClick={() => { setCursor('0'); setConfirm(null) }}>First page</button>}
    </div>
    <details><summary>Latest rejected score attempts : Likely Cheated</summary>
      <p>These negative or above-maximum attempts were rejected before saving a score.</p>
      {attempts?.key === key && (attempts.rows.length === 0 ? <p>No rejected score attempts.</p> : attempts.rows.map(attempt => <article className="moderation-record" key={attempt.id}>
        <p>{attempt.display_name ?? attempt.target_player_id} - {new Date(attempt.created_at).toLocaleString()}</p><pre>{JSON.stringify(JSON.parse(attempt.reason), null, 2)}</pre>
        <button type="button" className="game-button" disabled={busy} onClick={() => setTargetPlayer(attempt.target_player_id)}>Select player</button>
      </article>))}
    </details>
    <details><summary>Player moderation</summary>
      <label>Player ID<input value={targetPlayer} disabled={busy} onChange={event => setTargetPlayer(event.target.value)} /></label>
      <div className="online-actions">{['suspend', 'reinstate', 'suppress-profile', 'restore-profile'].map(action => <button type="button" className="game-button" key={action} disabled={busy || !validReason || !targetPlayer} onClick={() => void act('/api/v1/admin/players', targetPlayer, action)}>{action}</button>)}</div>
    </details>
  </div>
}

function SubmissionId({ id }: { id: string }) {
  const [state, setState] = useState<'idle' | 'copying' | 'copied' | 'failed'>('idle')
  const active = useRef(true)
  const copying = useRef(false)
  useEffect(() => { active.current = true; return () => { active.current = false } }, [])
  async function copy() {
    if (copying.current) return
    copying.current = true
    setState('copying')
    try {
      await navigator.clipboard.writeText(id)
      if (active.current) setState('copied')
    } catch {
      if (active.current) setState('failed')
    } finally { copying.current = false }
  }
  return <div className="moderation-submission-id">
    <span>Submission ID: <code>{id}</code></span>
    <button type="button" className="game-button moderation-copy" disabled={state === 'copying'} aria-label={`Copy submission ID ${id}`} onClick={() => void copy()}>Copy</button>
    <span role="status">{state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed. Select the ID to copy it.' : ''}</span>
  </div>
}
