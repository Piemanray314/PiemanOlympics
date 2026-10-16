import { useEffect, useRef, useState } from 'react'
import { api } from '../data/account.ts'
import { useAccount } from './accountContext.ts'
import { flagNames } from '../data/runFlags.ts'
import type { RunFlag } from '../data/runFlags.ts'
import { gameRegistry } from '../games/registry.ts'
import { formatScore } from '../types/records.ts'
import { publicProfileHref } from '../types/profile.ts'
import type { ModerationReplay } from '../types/physicsReplay.ts'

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
  const [result, setResult] = useState<{ key: string; submissions: Review[]; replays: ModerationReplay[]; nextCursor: string | null; failed?: boolean } | null>(null)
  const [message, setMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const actionController = useRef<AbortController | null>(null)
  const acting = useRef(false)
  const playerPanel = useRef<HTMLDetailsElement | null>(null)
  const playerInput = useRef<HTMLInputElement | null>(null)
  const effectiveReason = reason.trim() || account.moderationDefaultReason || ''
  const key = `${account.player?.id}:${status}:${flag}:${game}:${cursor}:${version}:${submissionId}`
  useEffect(() => {
    const controller = new AbortController()
    const query = new URLSearchParams(submissionId ? { submissionId } : { status, flag, gameId: game, cursor })
    void api<{ submissions: Review[]; replays?: ModerationReplay[]; nextCursor: string | null }>(`/api/v1/admin/submissions?${query}`, { signal: controller.signal })
      .then(value => { if (!controller.signal.aborted) setResult({ ...value, replays: value.replays ?? [], key }) })
      .catch(error => {
        if (!controller.signal.aborted) {
          setResult({ key, submissions: [], replays: [], nextCursor: null, failed: true })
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
    setSuccessMessage('')
    try { await store.login('reauth', controller.signal) }
    catch (error) { if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : 'Reauthentication failed.') }
    finally { acting.current = false; if (!controller.signal.aborted) setBusy(false) }
  }
  async function act(path: string, id: string, action: string, extra: { payloadHash?: string } = {}) {
    if (acting.current || !effectiveReason) return
    acting.current = true
    const controller = new AbortController()
    actionController.current = controller
    setBusy(true)
    setMessage('')
    setSuccessMessage('')
    try {
      await store.write(path, 'POST', { id, action, reason: effectiveReason, ...extra, ...(['delete-score', 'delete-replay'].includes(action) ? { confirm: action } : {}) }, controller.signal)
      if (controller.signal.aborted) return
      setConfirm(null)
      setVersion(value => value + 1)
      setSuccessMessage(action === 'delete-replay' ? 'Replay deleted from the global board. It can be restored while the original replay is retained.' : action === 'delete-score' ? 'Score deleted from online rankings and totals. The original record is retained for review.' : action === 'mark-clean' ? 'Marked clean. Tags removed; the original evidence is retained.' : 'Moderation updated.')
      await store.refresh(controller.signal)
    }
    catch (error) { if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : 'Moderation failed.') }
    finally { acting.current = false; if (!controller.signal.aborted) setBusy(false) }
  }
  function filter(change: () => void) { change(); setCursor('0'); setConfirm(null); setMessage(''); setSuccessMessage('') }
  function selectPlayer(id: string) {
    setTargetPlayer(id)
    if (playerPanel.current) playerPanel.current.open = true
    playerInput.current?.focus()
  }
  const validReason = effectiveReason.length > 0
  return <div className="moderation-panel">
    <p>Review flagged runs, remove scores from online rankings, or mark their tags clean. Browser records are independent. Every change requires a reason and is audited.</p>
    <p className="moderation-tags">Discord authentication lasts for this tab. Refreshing keeps it; closing the tab or signing out ends it.</p>
    <form onSubmit={event => { event.preventDefault(); filter(() => setSubmissionId(searchInput.trim())) }} aria-label="Search moderation by submission or replay ID">
      <label>Submission or replay ID<input type="search" value={searchInput} maxLength={64} disabled={busy} onChange={event => setSearchInput(event.target.value)} placeholder="Paste a submission or replay ID" aria-describedby="moderation-search-help" /></label>
      <div className="online-actions"><button type="submit" className="game-button" disabled={busy || !searchInput.trim()}>Search</button>
        <button type="button" className="game-button" disabled={busy || (!searchInput && !submissionId)} onClick={() => filter(() => { setSearchInput(''); setSubmissionId('') })}>Clear search</button></div>
      <p id="moderation-search-help" className="moderation-tags">Search by full submission or replay ID across games, flags and review statuses, including runs marked clean or deleted. Replays are searchable while retained.</p>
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
    <label>Reason for change<input value={reason} maxLength={300} disabled={busy} onChange={event => setReason(event.target.value)} placeholder={account.moderationDefaultReason ?? 'Why is this action appropriate?'} aria-describedby="moderation-reason-help" /></label>
    <p id="moderation-reason-help" className="moderation-tags">{account.moderationDefaultReason ? `Optional for your account. Leave blank to use “${account.moderationDefaultReason}”.` : 'Enter a reason to enable moderation changes.'}</p>
    <div className="online-actions"><button type="button" className="game-button" disabled={busy} onClick={() => { setConfirm(null); setVersion(value => value + 1); setMessage(''); setSuccessMessage('') }}>Refresh</button>
      <button type="button" className="game-button" disabled={busy || !account.discordConfigured} onClick={() => void reauthenticate()}>Reauthenticate with Discord</button></div>
    {message && <p role="status">{message}</p>}
    {successMessage && <p className="moderation-success" role="status">{successMessage}</p>}
    {result?.key !== key && <p role="status">Loading runs…</p>}
    {result?.key === key && result.submissions.map(row => {
      const game = gameRegistry.find(game => game.id === row.game_id)
      const originalFlags = [...new Set([...(JSON.parse(row.run_flags) as RunFlag[]), ...(row.impure ? ['impure' as const] : [])])]
      const score = formatScore(row.points, game?.scorePrecision ?? 1)
      return <article className="moderation-record" key={row.id}>
        <p><a href={publicProfileHref(row.account_number) ?? undefined}><strong>{row.display_name}</strong></a> - <strong>{score} Points</strong><br />{game ? `${game.category} — ${game.name}` : row.game_id} · {row.difficulty_id} - Version {row.scoring_version}<br />{new Date(row.accepted_at).toLocaleString()} - {row.review_status}</p>
        <p className="moderation-tags">{row.flags_cleared ? 'Marked clean - tags removed' : originalFlags.length ? originalFlags.map(flag => flagNames[flag]).join(' : ') : 'No tags'}{!row.flags_cleared && row.moderation_flag && ` : Internal flag: ${row.moderation_flag}`}</p>
        <details><summary>Run information{row.details_pruned_at && ' (compact record)'}</summary><pre>{JSON.stringify({ submissionId: row.id, ...JSON.parse(row.record_json), originalFlags, retainedEvidence: { positionError: row.evidence_position_error, perfect: row.evidence_perfect }, internalFlag: row.moderation_flag, tagsCleared: !!row.flags_cleared }, null, 2)}</pre></details>
        {row.investigation_hold === 1 && <p>Investigation hold: details will not be pruned.</p>}
        <div className="online-actions">
          {row.review_status !== 'rejected' && <button type="button" className="game-button" disabled={busy} onClick={() => setConfirm(row.id)}>Delete score…</button>}
          {row.review_status === 'pending-review' && <button type="button" className="game-button" disabled={busy || !validReason} onClick={() => void act('/api/v1/admin/submissions', row.id, 'approve')}>Approve score</button>}
          {['rejected', 'hidden'].includes(row.review_status) && <button type="button" className="game-button" disabled={busy || !validReason} onClick={() => void act('/api/v1/admin/submissions', row.id, 'reinstate')}>Restore score</button>}
          {(originalFlags.length > 0 || row.moderation_flag) && <button type="button" className="game-button" disabled={busy || !validReason} onClick={() => void act('/api/v1/admin/submissions', row.id, row.flags_cleared ? 'restore-flags' : 'mark-clean')}>{row.flags_cleared ? 'Restore tags' : 'Mark clean'}</button>}
          <button type="button" className="game-button" disabled={busy} onClick={() => selectPlayer(row.player_id)}>Select player</button>
        </div>
        {confirm === row.id && <div className="moderation-confirm" role="group" aria-label="Confirm score deletion">
          <p>Delete {row.display_name}’s {score}-point {game?.name ?? row.game_id} ({row.difficulty_id}) score from online rankings and totals? The original record is retained and can be restored.</p>
          <div className="online-actions"><button type="button" className="game-button" autoFocus disabled={busy || !validReason} onClick={() => void act('/api/v1/admin/submissions', row.id, 'delete-score')}>Confirm score deletion</button><button type="button" className="game-button" disabled={busy} onClick={() => setConfirm(null)}>Cancel</button></div>
          {!validReason && <p>Enter a reason above to confirm.</p>}
        </div>}
        <button type="button" className="game-button" disabled={busy || !validReason} onClick={() => void act('/api/v1/admin/submissions', row.id, row.investigation_hold ? 'release-details' : 'hold-details')}>{row.investigation_hold ? 'Release detail hold' : 'Hold details for investigation'}</button>
      </article>
    })}
    {result?.key === key && result.replays.map(row => <article className="moderation-record" key={`replay:${row.id}`}>
      <p><a href={publicProfileHref(row.account_number) ?? undefined}><strong>{row.display_name}</strong></a> - <strong>{row.points} Points</strong><br />Eliminate Basic · {row.difficulty_id}<br />{new Date(row.accepted_at).toLocaleString()} - {row.deleted ? 'Deleted replay' : 'Replay'}</p>
      <p>Replay ID: <code>{row.id}</code><br />Cost: {row.cost} - {row.validation}{row.oldVersion && ' : Old version'}{row.expired && ' : Expired'}</p>
      <p className="moderation-tags">Replay storage is separate from score submissions and player totals. Retained replays can be replaced, evicted or expire under the existing storage limits.</p>
      <details><summary>Replay information</summary><pre>{JSON.stringify({ replayId: row.id, deleted: row.deleted, ...JSON.parse(row.record_json) }, null, 2)}</pre></details>
      <div className="online-actions">
        {row.deleted ? <button type="button" className="game-button" disabled={busy || !validReason || row.expired} onClick={() => void act('/api/v1/admin/physics-replays', row.id, 'restore-replay', { payloadHash: row.payload_hash })}>Restore replay</button>
          : <button type="button" className="game-button" disabled={busy} onClick={() => setConfirm(`replay:${row.id}`)}>Delete replay…</button>}
        <button type="button" className="game-button" disabled={busy} onClick={() => selectPlayer(row.player_id)}>Select player</button>
      </div>
      {confirm === `replay:${row.id}` && <div className="moderation-confirm" role="group" aria-label="Confirm replay deletion">
        <p>Delete {row.display_name}’s {row.points}-point Eliminate Basic ({row.difficulty_id}) replay from the global board? The original replay can be restored while retained.</p>
        <div className="online-actions"><button type="button" className="game-button" autoFocus disabled={busy || !validReason} onClick={() => void act('/api/v1/admin/physics-replays', row.id, 'delete-replay', { payloadHash: row.payload_hash })}>Confirm replay deletion</button><button type="button" className="game-button" disabled={busy} onClick={() => setConfirm(null)}>Cancel</button></div>
        {!validReason && <p>Enter a reason above to confirm.</p>}
      </div>}
    </article>)}
    {result?.key === key && !result.failed && result.submissions.length === 0 && result.replays.length === 0 && <p>{submissionId ? 'No run found with that submission or replay ID. Replaced, evicted or expired replays may no longer be retained.' : 'No runs match these filters.'}</p>}
    <div className="online-actions">
      {result?.key === key && result.nextCursor && <button type="button" className="game-button" disabled={busy} onClick={() => { setCursor(result.nextCursor!); setConfirm(null) }}>Next page</button>}
      {cursor !== '0' && <button type="button" className="game-button" disabled={busy} onClick={() => { setCursor('0'); setConfirm(null) }}>First page</button>}
    </div>
    <details><summary>Latest rejected score attempts : Likely Cheated</summary>
      <p>These negative or above-maximum attempts were rejected before saving a score.</p>
      {attempts?.key === key && (attempts.rows.length === 0 ? <p>No rejected score attempts.</p> : attempts.rows.map(attempt => <article className="moderation-record" key={attempt.id}>
        <p>{attempt.display_name ?? attempt.target_player_id} - {new Date(attempt.created_at).toLocaleString()}</p><pre>{JSON.stringify(JSON.parse(attempt.reason), null, 2)}</pre>
        <button type="button" className="game-button" disabled={busy} onClick={() => selectPlayer(attempt.target_player_id)}>Select player</button>
      </article>))}
    </details>
    <details ref={playerPanel}><summary>Player moderation</summary>
      <label>Player ID<input ref={playerInput} value={targetPlayer} disabled={busy} onChange={event => setTargetPlayer(event.target.value)} /></label>
      <div className="online-actions">{['suspend', 'reinstate', 'suppress-profile', 'restore-profile'].map(action => <button type="button" className="game-button" key={action} disabled={busy || !validReason || !targetPlayer} onClick={() => void act('/api/v1/admin/players', targetPlayer, action)}>{action}</button>)}</div>
    </details>
  </div>
}
