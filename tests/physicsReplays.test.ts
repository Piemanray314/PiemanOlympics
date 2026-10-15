import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { LocalDatabase } from '../tooling/sqlite.ts'
import { applyMigrations } from '../tooling/migrations.ts'
import { createWorker } from '../worker/index.ts'
import { hash, randomToken } from '../worker/security.ts'
import { physicsVersionKey, prunePhysicsReplays } from '../worker/physicsReplays.ts'
import { createSetup, ENGINE_VERSION, points } from '../src/games/physics/eliminate-basic/logic.ts'
import type { Difficulty } from '../src/games/physics/eliminate-basic/logic.ts'
import type { GameRecord } from '../src/games/physics/eliminate-basic/records.ts'
import type { PhysicsReplayBoard, PhysicsReplayDetail } from '../src/types/physicsReplay.ts'
import type { Env } from '../worker/platform.ts'

function record(costIndex = 0, difficulty: Difficulty = 'normal'): GameRecord {
  const now = Date.now() - 1000
  const cost = [1, 2, 3, 5, 8, 12, 20][costIndex]
  const completedAt = new Date(now).toISOString()
  return { runId: crypto.randomUUID(), gameId: 'physics-eliminate-basic', difficultyId: difficulty, scoringVersion: 6, score: points(difficulty, cost), completedAt,
    details: { engineVersion: ENGINE_VERSION, physicsRevision: 1, setup: createSetup(difficulty), shots: [{ tick: 0, radius: 2, massIndex: costIndex, start: { x: 20, y: 20 }, release: { x: 10, y: 20 } }],
      tick: 600, cost, cleared: 23, status: 'cleared', startedAt: new Date(now - 10000).toISOString(), finishedAt: completedAt, verification: 'unverified' } }
}
async function fixture() {
  const db = new LocalDatabase()
  applyMigrations(db.database)
  const env: Env = { APP_ENV: 'local', DB: db, PUBLIC_ORIGIN: 'http://localhost:8787', LOCAL_DEVELOPMENT: 'true', SUBMISSIONS_ENABLED: 'true' }
  const app = createWorker()
  const player = async (moderator = false) => {
    const id = crypto.randomUUID(), token = randomToken(), csrf = randomToken(), now = Date.now()
    await db.prepare('INSERT INTO players(id, display_name, created_at, updated_at) VALUES (?, ?, ?, ?)').bind(id, 'Replay fixture', now, now).run()
    await db.prepare('INSERT INTO player_identities(id, player_id, provider_key, provider_subject, linked_at) VALUES (?, ?, ?, ?, ?)')
      .bind(crypto.randomUUID(), id, 'discord', moderator ? 'local-moderator-fixture' : id, now).run()
    await db.prepare('INSERT INTO sessions(token_hash, player_id, csrf_token, created_at, last_active_at, expires_at, authenticated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(await hash(token), id, csrf, now, now, now + 86400000, now).run()
    return { id, token, csrf }
  }
  type User = Awaited<ReturnType<typeof player>>
  const request = async (path: string, user?: User, input?: unknown, extra?: Record<string, string>) => app.fetch(new Request(env.PUBLIC_ORIGIN + path, {
    method: input === undefined ? 'GET' : 'POST', headers: { Origin: env.PUBLIC_ORIGIN, 'Content-Type': 'application/json',
      ...(user ? { Cookie: `po_local_session=${user.token}`, 'X-CSRF-Token': user.csrf } : {}), ...extra },
    ...(input === undefined ? {} : { body: JSON.stringify(input) }),
  }), env)
  const upload = async (user: User, value = record()) => request('/api/v1/physics-replays', user, { record: value, versionKey: await physicsVersionKey() })
  const board = async () => (await (await request('/api/v1/physics-replays?difficulty=normal')).json()) as PhysicsReplayBoard
  const detail = async (id: string) => (await (await request(`/api/v1/physics-replays/${id}`)).json()) as PhysicsReplayDetail
  return { db, env, app, player, request, upload, board, detail }
}

test('migration adds only bounded replay storage and preserves all existing tables and records', t => {
  const db = new LocalDatabase()
  t.after(() => db.close())
  const directory = new URL('../migrations/', import.meta.url)
  for (const name of readdirSync(directory).filter(n => n.endsWith('.sql') && n < '0018').sort()) db.database.exec(readFileSync(new URL(name, directory), 'utf8'))
  db.database.exec("INSERT INTO players(id, display_name, created_at, updated_at) VALUES ('preserve-player', 'Preserved', 1, 1)")
  const tables = db.database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map(r => String(r.name))
  const before = tables.map(name => db.database.prepare(`SELECT * FROM ${name} ORDER BY rowid`).all())
  db.database.exec(readFileSync(new URL('0018_physics_replays.sql', directory), 'utf8'))
  tables.forEach((name, i) => assert.deepEqual(db.database.prepare(`SELECT * FROM ${name} ORDER BY rowid`).all(), before[i]))
  assert.deepEqual(db.database.prepare('PRAGMA foreign_key_check').all(), [])
})

test('uploads accept only current approved settings, valid timing, cost and points; drop unknown fields', async t => {
  const f = await fixture(); t.after(() => f.db.close())
  const user = await f.player()
  for (const mutate of [
    (r: GameRecord) => { r.score++ }, (r: GameRecord) => { r.details.cost!++ }, (r: GameRecord) => { r.score = -1 },
    (r: GameRecord) => { r.details.setup.settings.gravity = 0 }, (r: GameRecord) => { r.details.setup.level.blocks.pop(); r.details.cleared-- },
    (r: GameRecord) => { r.details.engineVersion = 'future' }, (r: GameRecord) => { r.details.physicsRevision = 99 },
    (r: GameRecord) => { r.scoringVersion = 5; r.score = r.details.cost! }, (r: GameRecord) => { r.details.tick = 1e10 },
    (r: GameRecord) => { r.details.status = 'running'; r.details.finishedAt = null },
  ]) { const value = record(); mutate(value); assert.equal((await f.upload(user, value)).status, 400) }
  assert.equal((await f.request('/api/v1/physics-replays', user, { record: record(), versionKey: 'wrong' })).status, 409)
  const value = Object.assign(record(), { privateText: 'discard me', validation: 'validated' })
  Object.assign(value.details.shots[0], { privateText: 'discard me' })
  assert.equal((await f.upload(user, value)).status, 200)
  const current = await f.board()
  assert.equal(current.entries[0].validation, 'unverified')
  const detail = await f.detail(current.entries[0].id)
  assert(!JSON.stringify(detail.record).includes('discard me'))
  assert.equal(detail.record.score, 74)
  assert.equal((await f.upload(user, value)).status, 200)
  const changed = structuredClone(value); changed.details.shots[0].release.x = 11
  assert.equal((await f.upload(user, changed)).status, 409)
})

test('global storage keeps one best per player and ten per difficulty, atomically under concurrent uploads', async t => {
  const f = await fixture(); t.after(() => f.db.close())
  const user = await f.player()
  const values = [6, 5, 4, 3, 2, 1, 0].map(i => record(i))
  assert((await Promise.all(values.map(r => f.upload(user, r)))).every(r => r.status === 200))
  assert.equal((await f.board()).entries[0].points, 74)
  assert.equal(f.db.database.prepare('SELECT COUNT(*) n FROM physics_replays').get()!.n, 1)
  for (let i = 0; i < 12; i++) assert.equal((await f.upload(await f.player(), record(i % 7))).status, 200)
  assert.equal((await f.board()).entries.length, 10)
  assert.equal(f.db.database.prepare('SELECT COUNT(*) n FROM physics_replays').get()!.n, 10)
  assert.equal((await f.upload(user, record(0, 'hard'))).status, 200)
  assert.equal(f.db.database.prepare('SELECT COUNT(*) n FROM physics_replays').get()!.n, 11)
  const rows = f.db.database.prepare('SELECT points FROM physics_replays WHERE difficulty_id = ? ORDER BY points DESC').all('normal')
  assert(rows.every(r => Number(r.points) >= Number(rows.at(-1)!.points)))
})

test('all viewers may read; only fresh authorized moderators can attest the exact replay, never client roles', async t => {
  const f = await fixture(); t.after(() => f.db.close())
  const owner = await f.player(), moderator = await f.player(true)
  assert.equal((await f.upload(owner)).status, 200)
  const row = (await f.board()).entries[0]
  const detail = await f.detail(row.id)
  const path = `/api/v1/physics-replays/${row.id}/validation`
  const input = { payloadHash: detail.payloadHash, versionKey: detail.versionKey, validation: 'validated', moderator: true }
  assert.equal((await f.request(`/api/v1/physics-replays/${row.id}`)).status, 200)
  assert.equal((await f.detail(row.id)).entry.validation, 'unverified')
  assert.equal((await f.request(path, undefined, input)).status, 401)
  assert.equal((await f.request(path, owner, input)).status, 403)
  assert.equal((await f.request(path, moderator, input, { Origin: 'https://other.example' })).status, 403)
  assert.equal((await f.request(path, moderator, input, { 'X-CSRF-Token': 'wrong' })).status, 403)
  assert.equal((await f.request(path, moderator, { ...input, payloadHash: 'wrong' })).status, 409)
  assert.equal((await f.request(path, moderator, input)).status, 200)
  assert.equal((await f.detail(row.id)).entry.validation, 'validated')
  assert.equal((await f.request(path, moderator, { ...input, validation: 'invalidated' })).status, 200)
  assert.equal((await f.detail(row.id)).entry.validation, 'invalidated')
  await f.db.prepare('UPDATE sessions SET authenticated_at = ? WHERE player_id = ?').bind(Date.now() - 600001, moderator.id).run()
  assert.equal((await f.request(path, moderator, input)).status, 403)
  // A lower legitimate clear can replace a previously invalidated best.
  assert.equal((await f.upload(owner, record(6))).status, 200)
  assert.equal((await f.request(path, moderator, input)).status, 403)
  assert.equal((await f.board()).entries[0].validation, 'unverified')
})

test('version changes mark old runs immediately, preserve inputs for a full week, then prune without resetting expiry', async t => {
  const f = await fixture(); t.after(() => f.db.close())
  const user = await f.player(), moderator = await f.player(true)
  await f.upload(user)
  const row = (await f.board()).entries[0]
  const detail = await f.detail(row.id)
  const original = f.db.database.prepare('SELECT record_json FROM physics_replays').get()!.record_json
  await f.db.prepare("UPDATE physics_replays SET version_key = 'prior-physics-version'").run()
  const now = Date.now()
  const board = await f.board()
  assert.equal(board.entries.length, 0)
  assert.equal(board.oldEntries[0].oldVersion, true)
  const marked = Number(f.db.database.prepare('SELECT old_since FROM physics_replays').get()!.old_since)
  assert(marked >= now)
  assert.equal((await f.request(`/api/v1/physics-replays/${row.id}/validation`, moderator, { payloadHash: detail.payloadHash, versionKey: 'prior-physics-version', validation: 'validated' })).status, 409)
  await prunePhysicsReplays(f.env, marked + 7 * 86400000 - 1)
  assert.equal(f.db.database.prepare('SELECT record_json FROM physics_replays').get()!.record_json, original)
  await prunePhysicsReplays(f.env, marked + 7 * 86400000)
  assert.equal(f.db.database.prepare('SELECT COUNT(*) n FROM physics_replays').get()!.n, 0)
})

test('guest, opt-out, suspension, profile suppression, account deletion and production isolation are enforced', async t => {
  const f = await fixture(); t.after(() => f.db.close())
  const user = await f.player()
  assert.equal((await f.request('/api/v1/physics-replays', undefined, { record: record() })).status, 401)
  await f.db.prepare('UPDATE players SET automatic_submission = 0 WHERE id = ?').bind(user.id).run()
  assert.equal((await f.upload(user)).status, 403)
  await f.db.prepare('UPDATE players SET automatic_submission = 1 WHERE id = ?').bind(user.id).run()
  await f.upload(user)
  const id = (await f.board()).entries[0].id
  await f.db.prepare('UPDATE players SET profile_suppressed = 1 WHERE id = ?').bind(user.id).run()
  assert.equal((await f.board()).entries.length, 0)
  assert.equal((await f.request(`/api/v1/physics-replays/${id}`)).status, 404)
  await f.db.prepare("UPDATE players SET status = 'suspended' WHERE id = ?").bind(user.id).run()
  assert.equal((await f.upload(user)).status, 403)
  await f.db.prepare('DELETE FROM players WHERE id = ?').bind(user.id).run()
  assert.equal(f.db.database.prepare('SELECT COUNT(*) n FROM physics_replays').get()!.n, 0)
  f.env.APP_ENV = 'production'
  assert.equal((await f.request('/api/v1/physics-replays?difficulty=normal')).status, 503)
  await prunePhysicsReplays(f.env, Date.now())
  assert.deepEqual(f.db.database.prepare('PRAGMA foreign_key_check').all(), [])
})

test('revocation at the mutation boundary prevents queued uploads and moderator validation', async t => {
  for (const revoke of ['logout', 'suspend', 'unlink', 'expired', 'reauth']) {
    const f = await fixture(); t.after(() => f.db.close())
    const owner = await f.player(), moderator = await f.player(true)
    await f.upload(owner)
    const row = (await f.board()).entries[0], detail = await f.detail(row.id)
    const prepare = f.db.prepare.bind(f.db)
    f.db.prepare = query => {
      const statement = prepare(query)
      if (query.startsWith('UPDATE physics_replays SET validation')) {
        const run = statement.run.bind(statement)
        statement.run = async () => {
          if (revoke === 'logout') f.db.database.prepare('DELETE FROM sessions WHERE player_id = ?').run(moderator.id)
          if (revoke === 'suspend') f.db.database.prepare("UPDATE players SET status = 'suspended' WHERE id = ?").run(moderator.id)
          if (revoke === 'unlink') f.db.database.prepare('DELETE FROM player_identities WHERE player_id = ?').run(moderator.id)
          if (revoke === 'expired') f.db.database.prepare('UPDATE sessions SET expires_at = 0 WHERE player_id = ?').run(moderator.id)
          if (revoke === 'reauth') f.db.database.prepare('UPDATE sessions SET authenticated_at = 0 WHERE player_id = ?').run(moderator.id)
          return run()
        }
      }
      return statement
    }
    const reply = await f.request(`/api/v1/physics-replays/${row.id}/validation`, moderator, { payloadHash: detail.payloadHash, versionKey: detail.versionKey, validation: 'validated' })
    assert.equal(reply.status, 409)
    assert.equal((await f.detail(row.id)).entry.validation, 'unverified')
  }
  const f = await fixture(); t.after(() => f.db.close())
  const owner = await f.player()
  const batch = f.db.batch.bind(f.db)
  f.db.batch = async statements => { f.db.database.prepare('UPDATE players SET automatic_submission = 0 WHERE id = ?').run(owner.id); return batch(statements) }
  assert.equal((await f.upload(owner)).status, 403)
  assert.equal(f.db.database.prepare('SELECT COUNT(*) n FROM physics_replays').get()!.n, 0)
})

test('moderation ID search finds retained replays across filters, deletion states and public profile restrictions', async t => {
  const f = await fixture(); t.after(() => f.db.close())
  const owner = await f.player(), moderator = await f.player(true)
  await f.upload(owner)
  const row = (await f.board()).entries[0]
  const path = `/api/v1/admin/submissions?submissionId=${encodeURIComponent(` ${row.id.toUpperCase()} `)}&status=rejected&flag=likely-cheated&gameId=memory-numbers&cursor=50`
  assert.equal((await f.request(path)).status, 401)
  assert.equal((await f.request(path, owner)).status, 403)
  await f.db.prepare("UPDATE players SET status = 'suspended', profile_suppressed = 1 WHERE id = ?").bind(owner.id).run()
  await f.db.prepare('UPDATE physics_replays SET version_key = ?, old_since = ? WHERE id = ?').bind('old-fixture', Date.now() - 86400000, row.id).run()
  const reply = await f.request(path, moderator)
  assert.equal(reply.status, 200)
  assert.equal(reply.headers.get('cache-control'), 'no-store')
  const result = await reply.json() as { submissions: unknown[]; replays: { id: string; oldVersion: boolean; deleted: boolean }[]; nextCursor: unknown }
  assert.deepEqual(result.submissions, [])
  assert.equal(result.replays[0].id, row.id)
  assert.equal(result.replays[0].oldVersion, true)
  assert.equal(result.replays[0].deleted, false)
  assert.equal(result.nextCursor, null)
  assert.deepEqual((await (await f.request('/api/v1/admin/submissions', moderator)).json() as { replays: unknown[] }).replays, [])
  assert.equal((await f.request('/api/v1/admin/submissions?submissionId=invalid', moderator)).status, 400)
})

test('confirmed replay removal and restoration are audited, retain original inputs and never alter score totals', async t => {
  const f = await fixture(); t.after(() => f.db.close())
  const owner = await f.player(), moderator = await f.player(true)
  await f.upload(owner)
  const row = (await f.board()).entries[0], detail = await f.detail(row.id)
  const original = f.db.database.prepare('SELECT * FROM physics_replays WHERE id = ?').get(row.id)
  const statistics = f.db.database.prepare('SELECT * FROM player_statistics ORDER BY player_id').all()
  const input = { id: row.id, action: 'delete-replay', confirm: 'delete-replay', payloadHash: detail.payloadHash, reason: 'Disposable replay review' }
  const path = '/api/v1/admin/physics-replays'
  for (const [user, expected] of [[undefined, 401], [owner, 403]] as const) assert.equal((await f.request(path, user, input)).status, expected)
  for (const extra of [{ Origin: 'https://other.example' }, { 'X-CSRF-Token': 'wrong' }] as Record<string, string>[]) assert.equal((await f.request(path, moderator, input, extra)).status, 403)
  assert.equal((await f.request(path, moderator, { ...input, confirm: '' })).status, 400)
  assert.equal((await f.request(path, moderator, { ...input, reason: '' })).status, 400)
  assert.equal((await f.request(path, moderator, { ...input, payloadHash: 'stale' })).status, 409)
  assert.equal((await f.request(path, moderator, input)).status, 200)
  assert.equal((await f.request(path, moderator, input)).status, 200)
  assert.equal((await f.board()).entries.length, 0)
  assert.equal((await f.request(`/api/v1/physics-replays/${row.id}`)).status, 404)
  assert.deepEqual(f.db.database.prepare('SELECT * FROM physics_replays WHERE id = ?').get(row.id), original)
  const lookup = await (await f.request(`/api/v1/admin/submissions?submissionId=${row.id}`, moderator)).json() as { replays: { deleted: boolean }[] }
  assert.equal(lookup.replays[0].deleted, true)
  assert.equal(f.db.database.prepare("SELECT COUNT(*) n FROM moderation_actions WHERE action = 'delete-replay'").get()!.n, 1)
  const audit = f.db.database.prepare("SELECT actor_id,target_player_id,reason FROM moderation_actions WHERE action = 'delete-replay'").get()!
  assert.equal(audit.actor_id, moderator.id)
  assert.equal(audit.target_player_id, owner.id)
  assert.deepEqual(JSON.parse(String(audit.reason)), { replayId: row.id, payloadHash: detail.payloadHash, reason: input.reason })
  assert.equal((await f.request(path, moderator, { ...input, action: 'restore-replay' })).status, 200)
  assert.equal((await f.board()).entries[0].id, row.id)
  assert.deepEqual((await f.detail(row.id)).record, detail.record)
  assert.deepEqual(f.db.database.prepare('SELECT * FROM player_statistics ORDER BY player_id').all(), statistics)
  assert.equal(f.db.database.prepare('SELECT COUNT(*) n FROM submissions').get()!.n, 0)
})

test('removed replays can be replaced by a new weaker clear and do not displace visible entries from bounded storage', async t => {
  const f = await fixture(); t.after(() => f.db.close())
  const moderator = await f.player(true), owner = await f.player()
  await f.upload(owner)
  let row = (await f.board()).entries[0], detail = await f.detail(row.id)
  const remove = (id: string, payloadHash: string) => f.request('/api/v1/admin/physics-replays', moderator, { id, payloadHash, action: 'delete-replay', confirm: 'delete-replay', reason: 'Disposable replacement check' })
  await remove(row.id, detail.payloadHash)
  assert.equal((await f.upload(owner, record(6))).status, 200)
  const replacement = (await f.board()).entries[0]
  assert.notEqual(replacement.id, row.id)
  assert.equal(replacement.points, 55)
  assert.equal((await f.request('/api/v1/admin/physics-replays', moderator, { id: row.id, payloadHash: detail.payloadHash, action: 'restore-replay', reason: 'Already replaced' })).status, 404)
  for (let i = 0; i < 9; i++) await f.upload(await f.player())
  row = (await f.board()).entries[0]; detail = await f.detail(row.id)
  await remove(row.id, detail.payloadHash)
  await f.upload(await f.player(), record(6))
  assert.equal((await f.board()).entries.length, 10)
  assert.equal(f.db.database.prepare('SELECT COUNT(*) n FROM physics_replays').get()!.n, 10)
})

test('replay removal fails atomically on audit failure, changed inputs or moderator revocation at the write boundary', async t => {
  for (const revoke of ['audit-failure', 'logout', 'suspend', 'unlink', 'expired', 'reauth', 'replaced']) {
    const f = await fixture(); t.after(() => f.db.close())
    const owner = await f.player(), moderator = await f.player(true)
    await f.upload(owner)
    const row = (await f.board()).entries[0], detail = await f.detail(row.id)
    const batch = f.db.batch.bind(f.db)
    f.db.batch = async statements => {
      if (revoke === 'audit-failure') f.db.database.exec("CREATE TRIGGER fail_replay_state BEFORE INSERT ON moderation_actions WHEN NEW.action = 'delete-replay-state' BEGIN SELECT RAISE(ABORT, 'Synthetic state failure'); END")
      if (revoke === 'logout') f.db.database.prepare('DELETE FROM sessions WHERE player_id = ?').run(moderator.id)
      if (revoke === 'suspend') f.db.database.prepare("UPDATE players SET status = 'suspended' WHERE id = ?").run(moderator.id)
      if (revoke === 'unlink') f.db.database.prepare('DELETE FROM player_identities WHERE player_id = ?').run(moderator.id)
      if (revoke === 'expired') f.db.database.prepare('UPDATE sessions SET expires_at = 0 WHERE player_id = ?').run(moderator.id)
      if (revoke === 'reauth') f.db.database.prepare('UPDATE sessions SET authenticated_at = 0 WHERE player_id = ?').run(moderator.id)
      if (revoke === 'replaced') f.db.database.prepare('UPDATE physics_replays SET payload_hash = ? WHERE id = ?').run('changed', row.id)
      return batch(statements)
    }
    const reply = await f.request('/api/v1/admin/physics-replays', moderator, { id: row.id, payloadHash: detail.payloadHash, action: 'delete-replay', confirm: 'delete-replay', reason: 'Race check' })
    assert.equal(reply.status, revoke === 'audit-failure' ? 503 : 409)
    assert.equal(f.db.database.prepare('SELECT COUNT(*) n FROM moderation_actions').get()!.n, 0)
    assert.equal((await f.board()).entries.length, 1)
  }
})

test('deletion state survives actor account deletion, old replay expiry still applies, and production stays isolated', async t => {
  const f = await fixture(); t.after(() => f.db.close())
  const owner = await f.player(), moderator = await f.player(true)
  await f.upload(owner)
  const row = (await f.board()).entries[0], detail = await f.detail(row.id)
  const input = { id: row.id, payloadHash: detail.payloadHash, action: 'delete-replay', confirm: 'delete-replay', reason: 'Retained state check' }
  await f.request('/api/v1/admin/physics-replays', moderator, input)
  await f.db.prepare('DELETE FROM moderation_actions WHERE actor_id = ?').bind(moderator.id).run()
  await f.db.prepare('DELETE FROM players WHERE id = ?').bind(moderator.id).run()
  assert.equal((await f.board()).entries.length, 0)
  const nextModerator = await f.player(true)
  await f.db.prepare('UPDATE physics_replays SET old_since = ? WHERE id = ?').bind(Date.now() - 8 * 86400000, row.id).run()
  assert.equal((await f.request('/api/v1/admin/physics-replays', nextModerator, { ...input, action: 'restore-replay' })).status, 409)
  await prunePhysicsReplays(f.env, Date.now())
  assert.equal((await f.request('/api/v1/admin/physics-replays', nextModerator, { ...input, action: 'restore-replay' })).status, 404)
  f.env.APP_ENV = 'production'
  assert.equal((await f.request('/api/v1/admin/physics-replays', nextModerator, input)).status, 403)
  await f.db.prepare('DELETE FROM players WHERE id = ?').bind(owner.id).run()
  assert.equal(f.db.database.prepare('SELECT COUNT(*) n FROM moderation_actions').get()!.n, 0)
  assert.deepEqual(f.db.database.prepare('PRAGMA foreign_key_check').all(), [])
})

test('concurrent replay moderation applies one state transition and queued validation cannot revive a deleted replay', async t => {
  const f = await fixture(); t.after(() => f.db.close())
  const owner = await f.player(), moderator = await f.player(true)
  await f.upload(owner)
  const row = (await f.board()).entries[0], detail = await f.detail(row.id)
  const input = { id: row.id, payloadHash: detail.payloadHash, action: 'delete-replay', confirm: 'delete-replay', reason: 'Concurrent review' }
  const remove = () => f.request('/api/v1/admin/physics-replays', moderator, input)
  const replies = await Promise.all([remove(), remove()])
  assert(replies.some(reply => reply.status === 200))
  assert(replies.every(reply => [200, 409].includes(reply.status)))
  assert.equal(f.db.database.prepare("SELECT COUNT(*) n FROM moderation_actions WHERE action = 'delete-replay'").get()!.n, 1)
  await f.request('/api/v1/admin/physics-replays', moderator, { ...input, action: 'restore-replay' })
  const prepare = f.db.prepare.bind(f.db)
  f.db.prepare = query => {
    const statement = prepare(query)
    if (query.startsWith('UPDATE physics_replays SET validation')) {
      const run = statement.run.bind(statement)
      statement.run = async () => {
        assert.equal((await remove()).status, 200)
        return run()
      }
    }
    return statement
  }
  assert.equal((await f.request(`/api/v1/physics-replays/${row.id}/validation`, moderator, { payloadHash: detail.payloadHash, versionKey: detail.versionKey, validation: 'validated' })).status, 409)
  assert.equal((await f.board()).entries.length, 0)
  assert.equal(f.db.database.prepare('SELECT validation FROM physics_replays WHERE id = ?').get(row.id)!.validation, 'unverified')
})
