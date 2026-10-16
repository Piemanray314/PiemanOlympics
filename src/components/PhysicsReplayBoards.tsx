import { LeaderboardRow } from './LeaderboardRows.tsx'
import { LeaderboardCopyButton } from './LeaderboardCopyButton.tsx'
import { useAccount } from './accountContext.ts'
import { displayFlag, recordFlags } from '../data/runFlags.ts'
import type { RunRecord } from '../types/records.ts'
import type { PhysicsReplayBoard, PhysicsReplayEntry } from '../types/physicsReplay.ts'

const dateFormat = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })

export function PhysicsPersonalLeaderboard<R extends RunRecord>({ records, mode, unavailable, recordPoints, recordCost, currentRecord, onPlay, onExport, message }: {
  records: readonly R[]; mode: string; unavailable: boolean; recordPoints: (r: R) => number; recordCost: (r: R) => number
  currentRecord: (r: R) => boolean; onPlay: (r: R) => void; onExport: () => void; message: string
}) {
  return <section className="leaderboard-panel physics-replay-panel" aria-label="Personal Top 10">
    <h2>Personal Top 10</h2><p className="leaderboard-note">{mode} - All Time<br />This browser only</p>
    {unavailable ? <p role="status">Existing archive is unavailable and has been preserved.</p> : records.length === 0 ? <p>No completed records yet.</p>
      : <ol className="personal-rankings">{records.slice(0, 10).map((r, index) => <li key={r.runId}>
        <strong>{recordPoints(r)} Points <small>(Cost: {recordCost(r)})</small>{displayFlag(recordFlags(r)) && <span className="run-integrity-label"> : {displayFlag(recordFlags(r))}</span>}</strong>
        {!currentRecord(r) && <small className="eliminate-old">Old version</small>}
        <div className="physics-replay-actions"><time dateTime={r.completedAt}>{dateFormat.format(new Date(r.completedAt))}</time>
          <button className="game-button" aria-label={`Play replay ${index + 1}`} onClick={() => onPlay(r)}>▶</button></div>
      </li>)}</ol>}
    <p role="alert">{message}</p><button className="game-button" onClick={onExport}>Export saved inputs</button>
  </section>
}

export function PhysicsGlobalLeaderboard({ board, mode, message, onPlay }: {
  board: PhysicsReplayBoard | null; mode: string; message: string; onPlay: (entry: PhysicsReplayEntry) => void
}) {
  const { account } = useAccount()
  const row = (entry: PhysicsReplayEntry, index: number) => <LeaderboardRow key={entry.id} rank={index + 1} accountNumber={entry.player.accountNumber}
    name={entry.player.name} avatar={entry.player.avatarUrl} highlighted={entry.player.id === account.player?.id}>
    <strong className="board-value">{entry.points} Points <small>(Cost: {entry.cost})</small></strong>
    <small className={`eliminate-validation ${entry.validation}`}>{entry.validation === 'validated' ? 'Validated' : entry.validation === 'invalidated' ? 'Invalidated' : 'Unverified'}{entry.oldVersion && <span className="eliminate-old"> - Old version</span>}</small>
    <div className="physics-replay-actions"><time dateTime={entry.completedAt}>{dateFormat.format(new Date(entry.completedAt))}</time>
      {account.player?.moderator && account.player.status === 'active' && <LeaderboardCopyButton id={entry.id} kind="replay" />}
      <button className="game-button" aria-label={`Play replay by ${entry.player.name}`} onClick={() => onPlay(entry)}>▶</button></div>
  </LeaderboardRow>
  return <section className="leaderboard-panel physics-replay-panel" aria-label="Global Top 10">
    <h2>Global Top 10</h2><p className="leaderboard-note">{mode} - Best clear per player</p><p role="status">{message}</p>
    {!board ? <p>Loading global scores…</p> : <>{board.entries.length ? <ol className="board-rows">{board.entries.map(row)}</ol> : <p>No global replays yet.</p>}
      {!!board.oldEntries.length && <><h3>Old version</h3><p>Retained for one week after an update.</p><ol className="board-rows">{board.oldEntries.map(row)}</ol></>}
    </>}
  </section>
}

export function PhysicsReplayStatus({ eligible, message, needsReauthentication, onReauthenticate }: {
  eligible: boolean; message: string; needsReauthentication: boolean; onReauthenticate: () => void
}) {
  return <div className="eliminate-online-status"><p>{eligible ? 'Online eligible - Completed clears count toward player points and submit automatically.' : 'Local play - Sign in and enable automatic submission to record player points.'}</p>
    {message && <p role="status">{message}</p>}{needsReauthentication && <button className="game-button" onClick={onReauthenticate}>Sign in again to validate replays</button>}
  </div>
}
