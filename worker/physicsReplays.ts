import type { Env } from './platform.ts'
import type { Session } from './auth.ts'
import type { PhysicsReplayEntry } from '../src/types/physicsReplay.ts'
import { requireReauthentication } from './auth.ts'
import { assert, canonical, hash, rateLimit } from './security.ts'
import { moderatorWriteGuard } from './moderators.ts'
import { physicsReceiptReview } from './physicsScores.ts'
import { announcementStatements } from './recordAnnouncements.ts'
import { physicsReplayGame, physicsReplayGames, defaultPhysicsGameId } from './physicsReplayGames.ts'
import { recordCost } from '../src/games/physics/shared/eliminateRecords.ts'
import type { Difficulty } from '../src/games/physics/shared/eliminateLogic.ts'
import type { GameRecord } from '../src/games/physics/shared/eliminateRecords.ts'

export const physicsReplaysEnabled = (env: Env) => env.APP_ENV === 'staging' || env.APP_ENV === 'production' || env.APP_ENV === 'local' && env.LOCAL_DEVELOPMENT === 'true'
export const physicsVersionKey = (gameId: string = defaultPhysicsGameId) => hash(physicsReplayGame(gameId).currentVersion())
export async function compatiblePhysicsVersions(gameId: string = defaultPhysicsGameId) {
  const current = physicsReplayGame(gameId).currentVersion()
  const ordinary = JSON.parse(current)
  for (const setup of ordinary.setups) delete setup.settings.explosionModel
  return [await hash(current), await hash(canonical(ordinary))]
}
const versionSlots = '?, ?'
const week = 7 * 86400000
export const replayDeletedSql = (alias = 'r') => `EXISTS(SELECT 1 FROM moderation_actions rd WHERE rd.id = 'physics-replay:' || ${alias}.id AND rd.action = 'delete-replay-state')`
const order = "(r.validation = 'invalidated'), r.points DESC, r.cost, r.completed_at, r.client_run_id, r.id"
interface Row {
  id: string; game_id: string; player_id: string; username: string; account_number: string; avatar_url: string | null; points: number; cost: number
  validation: PhysicsReplayEntry['validation']; version_key: string; completed_at: string
  record_json: string; payload_hash: string; old_since: number | null
}
const visible = `JOIN players p ON p.id = r.player_id JOIN player_profiles n ON n.player_id = p.id WHERE p.status = 'active' AND p.profile_suppressed = 0 AND NOT ${replayDeletedSql()}`
function entry(row: Row, version: string): PhysicsReplayEntry {
  return { id: row.id, player: { id: row.player_id, name: row.username, accountNumber: String(row.account_number), avatarUrl: row.avatar_url }, points: row.points,
    cost: row.cost, validation: row.validation, oldVersion: row.version_key !== version, completedAt: row.completed_at }
}
function enabled(env: Env) { assert(physicsReplaysEnabled(env), 503, 'Physics replay leaderboards are unavailable.') }
export async function markOldPhysicsReplays(env: Env, now: number, gameId?: string) {
  if (!physicsReplaysEnabled(env)) return
  // Never reset an existing expiry, including after a code rollback.
  for (const game of gameId ? [physicsReplayGame(gameId)] : physicsReplayGames) {
    const versions = await compatiblePhysicsVersions(game.metadata.id)
    const version = versions[0]
    await env.DB.prepare('UPDATE profile_scoring SET physics_version = ?, scoring_version = ? WHERE game_id = ? AND (physics_version IS NOT ? OR scoring_version != ?)')
      .bind(version, game.metadata.scoringVersion, game.metadata.id, version, game.metadata.scoringVersion).run()
    await env.DB.prepare(`UPDATE physics_replays SET old_since = ? WHERE game_id = ? AND version_key NOT IN (${versionSlots}) AND old_since IS NULL`)
      .bind(now, game.metadata.id, ...versions).run()
  }
}
export async function prunePhysicsReplays(env: Env, now: number) {
  if (!physicsReplaysEnabled(env)) return
  await markOldPhysicsReplays(env, now)
  await env.DB.prepare('DELETE FROM physics_replays WHERE old_since <= ?').bind(now - week).run()
}
export async function physicsReplayBoard(env: Env, difficulty: string, now: number, gameId: string = defaultPhysicsGameId) {
  enabled(env)
  const { metadata } = physicsReplayGame(gameId)
  assert(['normal', 'hard', 'pieman'].includes(difficulty), 400, 'Invalid difficulty')
  await markOldPhysicsReplays(env, now, metadata.id)
  const version = await physicsVersionKey(metadata.id)
  const versions = await compatiblePhysicsVersions(metadata.id)
  const select = `SELECT r.*, n.username, p.avatar_url, CAST(n.account_number AS TEXT) account_number FROM physics_replays r ${visible}
    AND r.game_id = ? AND r.difficulty_id = ?`
  const [current, old] = await Promise.all([
    env.DB.prepare(`SELECT * FROM (SELECT r.*, n.username, p.avatar_url, CAST(n.account_number AS TEXT) account_number,
      ROW_NUMBER() OVER(PARTITION BY r.player_id ORDER BY ${order}) player_position FROM physics_replays r ${visible}
      AND r.game_id = ? AND r.difficulty_id = ? AND r.version_key IN (${versionSlots}) AND r.old_since IS NULL) r
      WHERE player_position = 1 ORDER BY ${order} LIMIT 10`).bind(metadata.id, difficulty, ...versions).all<Row>(),
    env.DB.prepare(`${select} AND (r.version_key NOT IN (${versionSlots}) OR r.old_since IS NOT NULL) AND (r.old_since IS NULL OR r.old_since > ?) ORDER BY r.accepted_at DESC LIMIT 30`)
      .bind(metadata.id, difficulty, ...versions, now - week).all<Row>(),
  ])
  return { gameId: metadata.id, entries: current.results.map(row => ({ ...entry(row, version), oldVersion: false })), oldEntries: old.results.map(row => ({ ...entry(row, version), oldVersion: true })), versionKey: version }
}
export async function physicsReplayDetail(env: Env, id: string, now: number) {
  enabled(env)
  const row = await env.DB.prepare(`SELECT r.*, n.username, p.avatar_url, CAST(n.account_number AS TEXT) account_number FROM physics_replays r ${visible}
    AND r.id = ? AND (r.old_since IS NULL OR r.old_since > ?)`).bind(id, now - week).first<Row>()
  assert(row, 404, 'Replay unavailable')
  const versions = await compatiblePhysicsVersions(row.game_id)
  return { entry: { ...entry(row, versions[0]), oldVersion: row.old_since !== null || !versions.includes(row.version_key) }, record: JSON.parse(row.record_json), payloadHash: row.payload_hash, versionKey: row.version_key }
}
export async function submitPhysicsReplay(env: Env, current: Session, input: Record<string, unknown>, now: number) {
  enabled(env)
  assert(env.SUBMISSIONS_ENABLED === 'true' && current.status === 'active' && current.automatic_submission, 403, 'Online replay submission is unavailable for this account.')
  await rateLimit(env, `submit:${current.player_id}`, 30, now)
  const raw = input.record
  const { metadata, createSetup, validateRecord, currentRecord } = physicsReplayGame((raw as { gameId?: unknown } | null)?.gameId)
  assert(validateRecord(raw) && currentRecord(raw) && raw.details.status === 'cleared', 400, 'Replay must be a current completed clear with matching points and cost.')
  assert(raw.runId.length <= 80, 400, 'Invalid run ID')
  // Public replay payloads retain only gameplay fields, never arbitrary client data.
  const record: GameRecord = { runId: raw.runId, gameId: raw.gameId, difficultyId: raw.difficultyId, scoringVersion: raw.scoringVersion,
    completedAt: raw.completedAt, score: raw.score, ...(raw.impure === undefined ? {} : { impure: raw.impure }), details: {
      engineVersion: raw.details.engineVersion, ...(raw.details.physicsRevision === undefined ? {} : { physicsRevision: raw.details.physicsRevision }),
      setup: createSetup(raw.difficultyId as Difficulty), shots: raw.details.shots.map(s => ({ tick: s.tick, radius: s.radius, massIndex: s.massIndex, ...(s.explosive ? { explosive: true } : {}),
        start: { x: s.start.x, y: s.start.y }, release: { x: s.release.x, y: s.release.y } })),
      tick: raw.details.tick, cost: raw.details.cost, cleared: raw.details.cleared, status: 'cleared', startedAt: raw.details.startedAt,
      finishedAt: raw.details.finishedAt, verification: 'unverified',
    } }
  assert(input.versionKey === await physicsVersionKey(metadata.id), 409, 'Physics or level updated. Refresh before starting another run.')
  const started = Date.parse(record.details.startedAt)
  const completed = Date.parse(record.completedAt)
  assert(typeof record.details.startedAt === 'string' && new Date(started).toISOString() === record.details.startedAt
    && new Date(completed).toISOString() === record.completedAt && started <= completed && completed <= now + 60000 && record.details.finishedAt === record.completedAt
    && record.details.tick * record.details.setup.settings.dt * 1000 <= completed - started + 2000, 400, 'Replay timing is invalid.')
  const text = canonical(record)
  assert(text.length <= 60000, 413, 'Replay is too large to upload. Its local record is preserved.')
  const payloadHash = await hash(text)
  const version = String(input.versionKey)
  const versions = await compatiblePhysicsVersions(metadata.id)
  await markOldPhysicsReplays(env, now, metadata.id)
  const receipt = await env.DB.prepare('SELECT id, payload_hash FROM submissions WHERE player_id = ? AND client_run_id = ?')
    .bind(current.player_id, record.runId).first<{ id: string; payload_hash: string }>()
  assert(!receipt || receipt.payload_hash === payloadHash, 409, 'Run was already uploaded with different inputs.')
  const existing = await env.DB.prepare('SELECT client_run_id, payload_hash FROM physics_replays WHERE player_id = ? AND game_id = ? AND difficulty_id = ? AND version_key = ?')
    .bind(current.player_id, metadata.id, record.difficultyId, version).first<{ client_run_id: string; payload_hash: string }>()
  if (existing?.client_run_id === record.runId) assert(existing.payload_hash === payloadHash, 409, 'Run was already uploaded with different inputs.')
  const id = receipt?.id ?? crypto.randomUUID()
  const eligible = `EXISTS(SELECT 1 FROM sessions s JOIN players p ON p.id = s.player_id WHERE s.token_hash = ? AND s.player_id = ?
    AND s.expires_at > ? AND s.last_active_at > ? AND p.status = 'active' AND p.automatic_submission = 1)`
  const bindings = [current.token_hash, current.player_id, now, now - 86400000]
  const receiptGuard = `${eligible} AND EXISTS(SELECT 1 FROM submissions ps WHERE ps.id = ? AND ps.payload_hash = ? AND ps.player_id = ? AND ps.review_status = 'accepted')`
  const receiptBindings = [...bindings, id, payloadHash, current.player_id]
  const compact = JSON.stringify({ runId: record.runId, gameId: record.gameId, difficultyId: record.difficultyId, scoringVersion: record.scoringVersion,
    completedAt: record.completedAt, score: record.score, ...(record.impure === undefined ? {} : { impure: record.impure }), details: { cost: recordCost(record) } })
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO submissions(id, ticket_id, player_id, client_run_id, game_id, difficulty_id, scoring_version, points, accepted_at,
      record_json, payload_hash, impure, review_status, details_pruned_at, physics_version)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'accepted', ?, ? WHERE ${eligible}
      ON CONFLICT(player_id, client_run_id) DO NOTHING`)
      .bind(id, 'physics:' + id, current.player_id, record.runId, record.gameId, record.difficultyId, record.scoringVersion, record.score, now,
        compact, payloadHash, record.impure ? 1 : 0, now, version, ...bindings),
    env.DB.prepare(`INSERT INTO physics_replays(id, player_id, game_id, difficulty_id, version_key, client_run_id, points, cost, completed_at, accepted_at, record_json, payload_hash)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${receiptGuard}
      ON CONFLICT(player_id, game_id, difficulty_id, version_key) DO UPDATE SET
        id = excluded.id, client_run_id = excluded.client_run_id, points = excluded.points, cost = excluded.cost, completed_at = excluded.completed_at,
        accepted_at = excluded.accepted_at, record_json = excluded.record_json, payload_hash = excluded.payload_hash,
        validation = 'unverified', validated_by = NULL, validated_at = NULL, old_since = NULL
      WHERE physics_replays.client_run_id != excluded.client_run_id AND (${replayDeletedSql('physics_replays')} OR physics_replays.validation = 'invalidated' OR physics_replays.old_since IS NOT NULL
        OR excluded.points > physics_replays.points OR excluded.points = physics_replays.points AND excluded.cost < physics_replays.cost)`)
      .bind(id, current.player_id, metadata.id, record.difficultyId, version, record.runId, record.score, recordCost(record), record.completedAt, now, text, payloadHash, ...receiptBindings),
    env.DB.prepare(`DELETE FROM physics_replays WHERE game_id = ? AND difficulty_id = ? AND version_key IN (${versionSlots}) AND id NOT IN
      (SELECT r.id FROM (SELECT r.*, ROW_NUMBER() OVER(PARTITION BY r.player_id ORDER BY ${replayDeletedSql()}, ${order}) player_position
        FROM physics_replays r WHERE r.game_id = ? AND r.difficulty_id = ? AND r.version_key IN (${versionSlots})) r
        WHERE player_position = 1 ORDER BY ${replayDeletedSql()}, ${order} LIMIT 10) AND ${receiptGuard}`)
      .bind(metadata.id, record.difficultyId, ...versions, metadata.id, record.difficultyId, ...versions, ...receiptBindings),
    // Structurally valid Eliminate clears are publicly eligible while Unverified.
    // Only fresh receipts can create events; retrying old uploads never backfills.
    ...(!receipt ? announcementStatements(env, id, now, { sql: receiptGuard, bindings: receiptBindings }) : []),
  ])
  const session = await env.DB.prepare(`SELECT 1 AS eligible WHERE ${eligible}`).bind(...bindings).first()
  assert(session, 403, 'Account settings changed. Replay was not uploaded.')
  const accepted = await env.DB.prepare('SELECT id, payload_hash, review_status FROM submissions WHERE player_id = ? AND client_run_id = ?')
    .bind(current.player_id, record.runId).first<{ id: string; payload_hash: string; review_status: string }>()
  assert(accepted?.payload_hash === payloadHash, 409, 'Run was already uploaded with different inputs.')
  const retained = await env.DB.prepare('SELECT id, payload_hash FROM physics_replays WHERE player_id = ? AND game_id = ? AND difficulty_id = ? AND version_key = ? AND client_run_id = ?')
    .bind(current.player_id, metadata.id, record.difficultyId, version, record.runId).first<{ id: string; payload_hash: string }>()
  assert(!retained || retained.payload_hash === payloadHash, 409, 'Run was already uploaded with different inputs.')
  return { retained: !!retained, counted: accepted.review_status === 'accepted' }
}
export async function validatePhysicsReplay(env: Env, current: Session, id: string, input: Record<string, unknown>, now: number) {
  enabled(env)
  assert(current.moderator && current.status === 'active', 403, 'Moderator access required')
  requireReauthentication(current)
  await rateLimit(env, `moderate:${current.player_id}`, 60, now)
  assert(input.validation === 'validated' || input.validation === 'invalidated', 400, 'Invalid validation result')
  const detail = await physicsReplayDetail(env, id, now)
  assert(input.versionKey === detail.versionKey, 409, 'Replay version changed. View it again.')
  assert(input.payloadHash === detail.payloadHash, 409, 'Replay changed. View it again.')
  const { validateRecord } = physicsReplayGame(detail.record.gameId)
  const matches = validateRecord(detail.record) && detail.record.score === detail.entry.points && recordCost(detail.record) === detail.entry.cost
  assert(input.validation !== 'validated' || matches, 400, 'Replay points or configuration are invalid.')
  const guard = moderatorWriteGuard(current, env, Date.now())
  const allowed = `EXISTS(SELECT 1 FROM physics_replays pr WHERE pr.id = ? AND pr.payload_hash = ? AND pr.validation = ? AND NOT ${replayDeletedSql('pr')}) AND ${guard.sql}`
  const [result] = await env.DB.batch([
    env.DB.prepare(`UPDATE physics_replays SET validation = ?, validated_by = ?, validated_at = ?
      WHERE id = ? AND payload_hash = ? AND version_key = ? AND (old_since IS NULL OR old_since > ?) AND NOT ${replayDeletedSql('physics_replays')} AND ${guard.sql}`)
      .bind(input.validation, current.player_id, now, id, detail.payloadHash, detail.versionKey, now - week, ...guard.bindings),
    physicsReceiptReview(env, detail.entry.player.id, detail.record.runId, detail.payloadHash, input.validation === 'invalidated' ? 'rejected' : 'accepted',
      { sql: allowed, bindings: [id, detail.payloadHash, input.validation, ...guard.bindings] }),
  ]) as { meta: { changes: number } }[]
  assert(result.meta.changes === 1, 409, 'Replay or moderator authorization changed. Reauthenticate and view it again.')
  return { validation: input.validation }
}
