import type { Env } from './platform.ts'
import type { Session } from './auth.ts'
import type { ModerationReplay } from '../src/types/physicsReplay.ts'
import { assert } from './security.ts'
import { moderatorWriteGuard } from './moderators.ts'
import { physicsReplaysEnabled, physicsVersionKey, replayDeletedSql } from './physicsReplays.ts'
import { physicsReceiptReview } from './physicsScores.ts'

export async function findModerationReplay(env: Env, id: string, now: number): Promise<ModerationReplay | null> {
  if (!physicsReplaysEnabled(env)) return null
  const row = await env.DB.prepare(`SELECT r.*, CAST(n.account_number AS TEXT) account_number, n.username AS display_name, ${replayDeletedSql()} AS deleted
    FROM physics_replays r JOIN player_profiles n ON n.player_id = r.player_id WHERE r.id = ?`).bind(id).first<ModerationReplay>()
  return row ? { ...row, deleted: !!row.deleted, oldVersion: row.old_since !== null || row.version_key !== await physicsVersionKey(row.game_id), expired: row.old_since !== null && row.old_since <= now - 7 * 86400000 } : null
}

// The indexed, nonidentifying state row survives deletion of the actor's audit rows.
// Replay data keeps its existing bounded replacement/eviction/expiry lifecycle.
export async function moderateReplay(env: Env, current: Session, input: Record<string, unknown>, reason: string, now: number) {
  assert(physicsReplaysEnabled(env), 503, 'Physics replay moderation is unavailable.')
  const id = String(input.id ?? '')
  const remove = input.action === 'delete-replay'
  assert(remove || input.action === 'restore-replay', 400, 'Invalid replay moderation action')
  if (remove) assert(input.confirm === 'delete-replay', 400, 'Confirm replay deletion')
  const row = await findModerationReplay(env, id, now)
  assert(row, 404, 'Replay unavailable. It may have been replaced, evicted or expired.')
  assert(input.payloadHash === row.payload_hash, 409, 'Replay changed. Refresh and review it again.')
  assert(remove || !row.expired, 409, 'This old replay has expired and cannot be restored.')
  const guard = moderatorWriteGuard(current, env, Date.now())
  const matches = `r.id = ? AND r.payload_hash = ? AND ${guard.sql}`
  const bindings = [id, row.payload_hash, ...guard.bindings]
  const previous = await env.DB.prepare(`SELECT 1 AS allowed FROM physics_replays r WHERE ${matches}`).bind(...bindings).first()
  assert(previous, 403, 'Moderator authorization changed. Reauthenticate and refresh.')
  if (row.deleted === remove) return { deleted: remove }
  const eligible = `${matches} AND ${replayDeletedSql()} = ?`
  const [audit, state] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO moderation_actions(id,actor_id,target_player_id,submission_id,action,reason,created_at)
      SELECT ?, ?, r.player_id, NULL, ?, ?, ? FROM physics_replays r WHERE ${eligible}`)
      .bind(crypto.randomUUID(), current.player_id, input.action, JSON.stringify({ replayId: id, payloadHash: row.payload_hash, reason }), now, ...bindings, remove ? 0 : 1),
    env.DB.prepare(`INSERT INTO moderation_actions(id,actor_id,target_player_id,submission_id,action,reason,created_at)
      SELECT 'physics-replay:' || r.id, NULL, r.player_id, NULL, ?, 'Replay visibility state', ? FROM physics_replays r WHERE ${eligible}
      ON CONFLICT(id) DO UPDATE SET action = excluded.action, created_at = excluded.created_at`)
      .bind(remove ? 'delete-replay-state' : 'restore-replay-state', now, ...bindings, remove ? 0 : 1),
    physicsReceiptReview(env, row.player_id, row.client_run_id, row.payload_hash, remove ? 'hidden' : row.validation === 'invalidated' ? 'rejected' : 'accepted', {
      sql: `EXISTS(SELECT 1 FROM physics_replays r WHERE ${matches} AND ${replayDeletedSql()} = ?)`,
      bindings: [...bindings, remove ? 1 : 0],
    }),
  ]) as { meta: { changes: number } }[]
  assert(audit.meta.changes === 1 && state.meta.changes === 1, 409, 'Replay or moderator authorization changed. Refresh and review it again.')
  return { deleted: remove }
}
