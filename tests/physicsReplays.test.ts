import assert from 'node:assert/strict'
import test from 'node:test'
import { tabAuthenticationProof } from '../worker/tabAuthentication.ts'
import { readFileSync, readdirSync } from 'node:fs'
import { LocalDatabase } from '../tooling/sqlite.ts'
import { applyMigrations } from '../tooling/migrations.ts'
import { createWorker } from '../worker/index.ts'
import { canonical, hash, randomToken } from '../worker/security.ts'
import { physicsReplayGames } from '../worker/physicsReplayGames.ts'
import { cookieName } from '../worker/security.ts'
import { compatiblePhysicsVersions, physicsVersionKey, prunePhysicsReplays } from '../worker/physicsReplays.ts'
import { deliverAnnouncements } from '../worker/recordAnnouncements.ts'
import { createSetup, ENGINE_VERSION, points } from '../src/games/physics/eliminate-basic/logic.ts'
import type { Difficulty } from '../src/games/physics/eliminate-basic/logic.ts'
import type { GameRecord } from '../src/games/physics/eliminate-basic/records.ts'
import type { PhysicsReplayBoard, PhysicsReplayDetail } from '../src/types/physicsReplay.ts'
import type { Env, ExecutionContext } from '../worker/platform.ts'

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
    return { id, token, csrf, authenticatedAt: now, reauth: await tabAuthenticationProof(await hash(token), now) }
  }
  type User = Awaited<ReturnType<typeof player>>
  const request = async (path: string, user?: User, input?: unknown, extra?: Record<string, string>, context?: ExecutionContext) => app.fetch(new Request(env.PUBLIC_ORIGIN + path, {
    method: input === undefined ? 'GET' : 'POST', headers: { Origin: env.PUBLIC_ORIGIN, 'Content-Type': 'application/json',
      ...(user ? { Cookie: `${cookieName(env)}=${user.token}`, 'X-CSRF-Token': user.csrf, 'X-Reauthentication-Token': user.reauth } : {}), ...extra },
    ...(input === undefined ? {} : { body: JSON.stringify(input) }),
  }), env, context)
  const upload = async (user: User, value = record()) => request('/api/v1/physics-replays', user, { record: value, versionKey: await physicsVersionKey(value.gameId) })
  const board = async (gameId = 'physics-eliminate-basic', difficulty = 'normal') => (await (await request('/api/v1/physics-replays?' + new URLSearchParams({ gameId, difficulty }))).json()) as PhysicsReplayBoard
  const detail = async (id: string) => (await (await request(`/api/v1/physics-replays/${id}`)).json()) as PhysicsReplayDetail
  return { db, env, app, player, request, upload, board, detail }
}

const announcementEvents = (f: Awaited<ReturnType<typeof fixture>>) => f.db.database.prepare('SELECT * FROM discord_record_events ORDER BY sequence').all()
function enableReplayAnnouncements(f: Awaited<ReturnType<typeof fixture>>, delivery = false) {
  f.env.RECORD_ANNOUNCEMENTS_ENABLED = 'true'
  if (delivery) {
    f.env.DISCORD_RECORD_WEBHOOK_ID = '111111111111111111'
    f.env.DISCORD_RECORD_WEBHOOK_URL = 'https://discord.com/api/webhooks/111111111111111111/synthetic-test-token'
  }
}

test('Eliminate announces fresh Unverified numerical records across all games and difficulties, including self improvements but never ties or first scores', async t => {
  const f = await fixture(); t.after(() => f.db.close())
  enableReplayAnnouncements(f)
  for (const game of physicsReplayGames) for (const mode of ['normal', 'hard', 'pieman'] as const) {
    const owner = await f.player(), other = await f.player()
    const before = announcementEvents(f).length
    const first = gameRecord(game, mode, 2)
    assert.equal((await f.upload(owner, first)).status, 200)
    assert.equal(announcementEvents(f).length, before)
    const improvement = gameRecord(game, mode, 1)
    assert.equal((await f.upload(owner, improvement)).status, 200)
    assert.equal((await f.upload(owner, improvement)).status, 200)
    assert.equal((await f.upload(other, gameRecord(game, mode, 1))).status, 200)
    assert.equal((await f.upload(owner, gameRecord(game, mode, 0))).status, 200)
    const events = announcementEvents(f).slice(before)
    assert.deepEqual(events.map(e => [e.new_score, e.previous_score]), [[improvement.score, first.score], [improvement.score + 1, improvement.score]])
    assert(events.every(e => e.game_id === game.metadata.id && e.difficulty_id === mode && e.state === 'pending'))
    const row = (await f.board(game.metadata.id, mode)).entries[0]
    assert.equal(row.validation, 'unverified')
    assert.equal(f.db.database.prepare('SELECT announcement_verified FROM submissions WHERE id = ?').get(row.id)!.announcement_verified, 0, 'An announcement must not claim moderator verification')
  }
})

test('concurrent Eliminate uploads and duplicate retries serialize record events with immutable prior highs', async t => {
  const f = await fixture(); t.after(() => f.db.close())
  enableReplayAnnouncements(f)
  const owner = await f.player(), other = await f.player()
  await f.upload(owner, record(2))
  const next = record(1), best = record(0)
  const replies = await Promise.all([f.upload(owner, next), f.upload(other, record(1)), f.upload(owner, best), f.upload(owner, best)])
  assert(replies.every(response => response.status === 200))
  const events = announcementEvents(f)
  assert(events.length >= 1 && events.length <= 2)
  assert.equal(new Set(events.map(e => e.id)).size, events.length)
  assert.equal(new Set(events.map(e => e.submission_id)).size, events.length)
  assert.equal(events[0].previous_score, 72)
  assert.equal(events.at(-1)!.new_score, 74)
  assert(events.every((event, i) => Number(event.new_score) > Number(event.previous_score) && (!i || event.previous_score === events[i - 1].new_score)))
})

test('Eliminate retries do not backfill old records, and impure or rejected uploads never announce', async t => {
  const f = await fixture(); t.after(() => f.db.close())
  const user = await f.player()
  await f.upload(user, record(2))
  const old = record(1)
  await f.upload(user, old)
  enableReplayAnnouncements(f)
  await f.upload(user, old)
  assert.equal(announcementEvents(f).length, 0)
  const forged = record(0); forged.score++
  assert.equal((await f.upload(user, forged)).status, 400)
  const impure = record(0); impure.impure = true
  assert.equal((await f.upload(user, impure)).status, 200)
  assert.equal(announcementEvents(f).length, 0)
  assert.equal(f.db.database.prepare('SELECT announcement_checked FROM submissions WHERE client_run_id = ?').get(impure.runId)!.announcement_checked, 1)
})

test('Eliminate announcement comparisons exclude incompatible physics and include compatible ordinary-shot receipts', async t => {
  for (const compatible of [false, true]) {
    const f = await fixture(); t.after(() => f.db.close())
    enableReplayAnnouncements(f)
    const owner = await f.player(), other = await f.player()
    const [current, ordinary] = await compatiblePhysicsVersions()
    const previous = compatible ? 72 : 999
    f.db.database.prepare(`INSERT INTO submissions(id,ticket_id,player_id,client_run_id,game_id,difficulty_id,scoring_version,points,accepted_at,record_json,payload_hash,impure,review_status,physics_version,announcement_checked)
      VALUES ('prior','physics:prior',?,'prior-run','physics-eliminate-basic','normal',6,?,1,'{}','prior-hash',0,'accepted',?,1)`)
      .run(other.id, previous, compatible ? ordinary : 'incompatible-level')
    const value = record(1)
    assert.equal((await f.upload(owner, value)).status, 200)
    assert.equal(announcementEvents(f).length, compatible ? 1 : 0)
    if (compatible) {
      assert.equal(announcementEvents(f)[0].previous_score, 72)
      assert.equal(f.db.database.prepare('SELECT physics_version FROM profile_scoring WHERE game_id = ?').get(value.gameId)!.physics_version, current)
    } else {
      assert.equal((await f.upload(owner, record(0))).status, 200)
      assert.equal(announcementEvents(f)[0].previous_score, 73)
    }
  }
})

test('Eliminate receipt and announcement creation roll back together on an outbox failure', async t => {
  const f = await fixture(); t.after(() => f.db.close())
  enableReplayAnnouncements(f)
  const user = await f.player()
  await f.upload(user, record(2))
  f.db.database.exec("CREATE TRIGGER fail_outbox BEFORE INSERT ON discord_record_events BEGIN SELECT RAISE(ABORT, 'Synthetic outbox failure'); END")
  const next = record(1)
  assert.equal((await f.upload(user, next)).status, 503)
  assert.equal(f.db.database.prepare('SELECT id FROM submissions WHERE client_run_id = ?').get(next.runId), undefined)
  assert.equal((await f.board()).entries[0].points, 72)
  assert.equal(announcementEvents(f).length, 0)
})

test('Eliminate delivery accepts Unverified clears, retries rate limits and cancels invalidated or outdated records', async t => {
  for (const outcome of ['rate-limit', 'invalidated', 'old-version', 'catalog-mismatch']) {
    const f = await fixture(); t.after(() => f.db.close())
    enableReplayAnnouncements(f, true)
    const user = await f.player()
    await f.upload(user, record(2))
    await f.upload(user, record(1))
    const event = announcementEvents(f)[0]
    if (outcome === 'invalidated') await f.db.prepare("UPDATE submissions SET review_status = 'rejected' WHERE id = ?").bind(event.submission_id).run()
    if (outcome === 'old-version') await f.db.prepare("UPDATE profile_scoring SET physics_version = 'future-level' WHERE game_id = 'physics-eliminate-basic'").run()
    if (outcome === 'catalog-mismatch') {
      const current = await physicsVersionKey()
      f.db.database.prepare('INSERT INTO physics_compatible_versions VALUES (?, ?, ?)').run('physics-eliminate-basic', current, 'a'.repeat(64))
      f.db.database.prepare('UPDATE profile_scoring SET physics_version = ? WHERE game_id = ?').run('a'.repeat(64), 'physics-eliminate-basic')
    }
    let calls = 0
    await deliverAnnouncements(f.env, async () => { calls++; return Response.json({ retry_after: 1 }, { status: 429 }) }, () => 1000)
    assert.equal(calls, outcome === 'rate-limit' ? 1 : 0)
    assert.equal(announcementEvents(f)[0].state, outcome === 'rate-limit' ? 'pending' : 'cancelled')
    if (outcome === 'rate-limit') {
      await deliverAnnouncements(f.env, async (_, input) => {
        const body = JSON.parse(String(input?.body))
        assert.equal(body.embeds[0].fields[0].value, 'Eliminate Basic · Normal')
        assert(body.embeds[0].url.includes('gameId=physics-eliminate-basic'))
        return Response.json({ id: '123' })
      }, () => 3000)
      assert.equal(announcementEvents(f)[0].state, 'sent')
    }
  }
})

test('Eliminate upload dispatches Discord in waitUntil after commit without waiting for delivery', async t => {
  const f = await fixture(); t.after(() => f.db.close())
  enableReplayAnnouncements(f, true)
  const user = await f.player()
  await f.upload(user, record(2))
  let release!: (response: Response) => void
  let started!: () => void
  const sending = new Promise<void>(resolve => { started = resolve })
  t.mock.method(globalThis, 'fetch', async () => { started(); return new Promise<Response>(resolve => { release = resolve }) })
  const pending: Promise<unknown>[] = []
  const value = record(1)
  const reply = await f.request('/api/v1/physics-replays', user, { record: value, versionKey: await physicsVersionKey() }, undefined, { waitUntil: promise => pending.push(promise) })
  assert.equal(reply.status, 200)
  assert.equal(pending.length, 1)
  await sending
  assert.equal(f.db.database.prepare('SELECT review_status FROM submissions WHERE client_run_id = ?').get(value.runId)!.review_status, 'accepted')
  release(Response.json({ id: '123' }))
  await Promise.all(pending)
  assert.equal(announcementEvents(f)[0].state, 'sent')
})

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
  value.details.shots[0].explosive = true
  assert.equal((await f.upload(user, value)).status, 200)
  const current = await f.board()
  assert.equal(current.entries[0].validation, 'unverified')
  const detail = await f.detail(current.entries[0].id)
  assert(!JSON.stringify(detail.record).includes('discard me'))
  assert.equal((detail.record as GameRecord).details.shots[0].explosive, true)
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
  assert.equal((await f.request(`/api/v1/physics-replays/${row.id}/validation`, moderator, { payloadHash: detail.payloadHash, versionKey: 'prior-physics-version', validation: 'validated' })).status, 200)
  await prunePhysicsReplays(f.env, marked + 7 * 86400000 - 1)
  assert.equal(f.db.database.prepare('SELECT record_json FROM physics_replays').get()!.record_json, original)
  await prunePhysicsReplays(f.env, marked + 7 * 86400000)
  assert.equal(f.db.database.prepare('SELECT COUNT(*) n FROM physics_replays').get()!.n, 0)
})

test('guest, opt-out, suspension, profile suppression, account deletion and preview isolation are enforced', async t => {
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
  f.env.APP_ENV = 'preview'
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
    const batch = f.db.batch.bind(f.db)
    f.db.batch = async statements => {
      if (revoke === 'logout') f.db.database.prepare('DELETE FROM sessions WHERE player_id = ?').run(moderator.id)
      if (revoke === 'suspend') f.db.database.prepare("UPDATE players SET status = 'suspended' WHERE id = ?").run(moderator.id)
      if (revoke === 'unlink') f.db.database.prepare('DELETE FROM player_identities WHERE player_id = ?').run(moderator.id)
      if (revoke === 'expired') f.db.database.prepare('UPDATE sessions SET expires_at = 0 WHERE player_id = ?').run(moderator.id)
      if (revoke === 'reauth') f.db.database.prepare('UPDATE sessions SET authenticated_at = 0 WHERE player_id = ?').run(moderator.id)
      return batch(statements)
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
  assert.equal(result.submissions.length, 1)
  assert.equal(result.replays[0].id, row.id)
  assert.equal(result.replays[0].oldVersion, true)
  assert.equal(result.replays[0].deleted, false)
  assert.equal(result.nextCursor, null)
  assert.deepEqual((await (await f.request('/api/v1/admin/submissions', moderator)).json() as { replays: unknown[] }).replays, [])
  assert.equal((await f.request('/api/v1/admin/submissions?submissionId=invalid', moderator)).status, 400)
})

test('confirmed replay removal and restoration are audited, retain inputs and restore counted score totals exactly once', async t => {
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
  assert.equal(f.db.database.prepare('SELECT lifetime_games FROM player_statistics WHERE player_id = ?').get(owner.id)!.lifetime_games, 0)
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
  const withoutRevision = (rows: typeof statistics) => rows.map(row => ({ ...row, revision: 0 }))
  assert.deepEqual(withoutRevision(f.db.database.prepare('SELECT * FROM player_statistics ORDER BY player_id').all()), withoutRevision(statistics))
  assert.equal(f.db.database.prepare('SELECT COUNT(*) n FROM submissions').get()!.n, 1)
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
  const batch = f.db.batch.bind(f.db)
  let removing = false
  f.db.batch = async statements => {
    if (!removing) { removing = true; assert.equal((await remove()).status, 200) }
    return batch(statements)
  }
  assert.equal((await f.request(`/api/v1/physics-replays/${row.id}/validation`, moderator, { payloadHash: detail.payloadHash, versionKey: detail.versionKey, validation: 'validated' })).status, 409)
  assert.equal((await f.board()).entries.length, 0)
  assert.equal(f.db.database.prepare('SELECT validation FROM physics_replays WHERE id = ?').get(row.id)!.validation, 'unverified')
})

function gameRecord(game: typeof physicsReplayGames[number], difficulty: Difficulty, costIndex = 0): GameRecord {
  const value = record(costIndex, difficulty)
  value.gameId = game.metadata.id
  value.scoringVersion = game.metadata.scoringVersion
  value.details.setup = game.createSetup(difficulty)
  value.details.cleared = value.details.setup.level.blocks.length
  value.details.shots[0].start = { x: 10, y: 10 }
  const targets = game.maxPoints
  value.score = Math.max(0, targets[['normal', 'hard', 'pieman'].indexOf(difficulty)] - value.details.cost!)
  return value
}

test('all eight games have independent Top 10 boards, difficulties, per-player bests and concurrent eviction', async t => {
  const f = await fixture(); t.after(() => f.db.close())
  const users = await Promise.all(Array.from({ length: 11 }, () => f.player()))
  for (const game of physicsReplayGames) for (const mode of ['normal', 'hard', 'pieman'] as const) {
    const replies = await Promise.all(users.map(user => f.upload(user, gameRecord(game, mode, 6))))
    assert(replies.every(reply => reply.status === 200))
    const board = await f.board(game.metadata.id, mode)
    assert.equal(board.gameId, game.metadata.id)
    assert.equal(board.entries.length, 10)
    assert.equal(new Set(board.entries.map(row => row.player.id)).size, 10)
    assert.equal(board.oldEntries.length, 0)
    assert(board.entries.every(row => row.validation === 'unverified'))
    for (const row of [board.entries[0], board.entries.at(-1)!]) {
      const detail = await f.detail(row.id)
      assert.equal(detail.record.gameId, game.metadata.id)
      assert.equal(detail.record.difficultyId, mode)
      assert.equal(row.validation, 'unverified')
    }
  }
  assert.equal(f.db.database.prepare('SELECT COUNT(*) n FROM physics_replays').get()!.n, physicsReplayGames.length * 30)
  const unaffected = await f.board('physics-eliminate-stars')
  const tower = physicsReplayGames.find(game => game.metadata.id === 'physics-eliminate-tower')!
  const better = gameRecord(tower, 'normal')
  assert.equal((await f.upload(users[10], better)).status, 200)
  const board = await f.board(tower.metadata.id)
  assert.equal(board.entries.length, 10)
  assert.equal(board.entries[0].player.id, users[10].id)
  assert.equal(board.entries[0].cost, 1)
  assert.equal((await f.upload(users[10], gameRecord(tower, 'normal', 6))).status, 200)
  assert.equal((await f.board(tower.metadata.id)).entries[0].cost, 1)
  assert.deepEqual(await f.board('physics-eliminate-stars'), unaffected)
  assert.equal(f.db.database.prepare('SELECT COUNT(*) n FROM submissions').get()!.n, physicsReplayGames.length * 33 + 2)
})

test('new games reject cross-game fingerprints and forged scores, preserve other versions, and support moderation by ID', async t => {
  const f = await fixture(); t.after(() => f.db.close())
  const owner = await f.player(), moderator = await f.player(true)
  for (const game of physicsReplayGames.slice(1)) {
    const value = gameRecord(game, 'normal')
    assert.equal((await f.request('/api/v1/physics-replays', owner, { record: value, versionKey: await physicsVersionKey() })).status, 409)
    const forged = structuredClone(value); forged.score++
    assert.equal((await f.upload(owner, forged)).status, 400)
    assert.equal((await f.upload(owner, value)).status, 200)
    const row = (await f.board(game.metadata.id)).entries[0]
    const detail = await f.detail(row.id)
    const report = { payloadHash: detail.payloadHash, versionKey: detail.versionKey, validation: 'validated' }
    assert.equal((await f.request('/api/v1/physics-replays/' + row.id + '/validation', owner, report)).status, 403)
    assert.equal((await f.request('/api/v1/physics-replays/' + row.id + '/validation', moderator, report)).status, 200)
    const lookup = await (await f.request('/api/v1/admin/submissions?submissionId=' + row.id, moderator)).json() as { replays: { oldVersion: boolean; game_id: string }[] }
    assert.equal(lookup.replays[0].game_id, game.metadata.id)
    assert.equal(lookup.replays[0].oldVersion, false)
    const remove = { id: row.id, payloadHash: detail.payloadHash, action: 'delete-replay', confirm: 'delete-replay', reason: 'Synthetic game isolation check' }
    assert.equal((await f.request('/api/v1/admin/physics-replays', moderator, remove)).status, 200)
    assert.equal((await f.board(game.metadata.id)).entries.length, 0)
    assert.equal((await f.request('/api/v1/admin/physics-replays', moderator, { ...remove, action: 'restore-replay' })).status, 200)
    assert.equal((await f.detail(row.id)).entry.validation, 'validated')
  }
  const basic = record(); assert.equal((await f.upload(owner, basic)).status, 200)
  const basicId = (await f.board()).entries[0].id
  const towerId = (await f.board('physics-eliminate-tower')).entries[0].id
  await f.db.prepare("UPDATE physics_replays SET version_key = 'previous-tower' WHERE id = ?").bind(towerId).run()
  const old = await f.board('physics-eliminate-tower')
  assert.equal(old.entries.length, 0); assert.equal(old.oldEntries.length, 1)
  assert.equal((await f.detail(basicId)).entry.oldVersion, false)
  const stamp = Number(f.db.database.prepare('SELECT old_since FROM physics_replays WHERE id = ?').get(towerId)!.old_since)
  await prunePhysicsReplays(f.env, stamp + 7 * 86400000)
  assert.equal((await f.request('/api/v1/physics-replays/' + towerId)).status, 404)
  assert.equal((await f.detail(basicId)).entry.oldVersion, false)
  for (const bad of ['reaction-simple', '__proto__', 'physics-eliminate-other']) assert.equal((await f.request('/api/v1/physics-replays?gameId=' + bad)).status, 400)
})

test('production replay support keeps host, opt-in and CSRF guards while preview and nonlocal development stay disabled', async t => {
  const f = await fixture(); t.after(() => f.db.close())
  const owner = await f.player()
  f.env.APP_ENV = 'production'; f.env.LOCAL_DEVELOPMENT = 'false'; f.env.PUBLIC_ORIGIN = 'https://production-fixture.example'
  for (const game of physicsReplayGames) {
    assert.equal((await f.upload(owner, gameRecord(game, 'normal'))).status, 200)
    assert.equal((await f.board(game.metadata.id)).entries.length, 1)
  }
  const wrongHost = await f.app.fetch(new Request('https://other.example/api/v1/physics-replays'), f.env)
  assert.equal(wrongHost.status, 403)
  const value = gameRecord(physicsReplayGames[1], 'hard')
  assert.equal((await f.request('/api/v1/physics-replays', owner, { record: value, versionKey: await physicsVersionKey(value.gameId) }, { 'X-CSRF-Token': 'wrong' })).status, 403)
  f.env.SUBMISSIONS_ENABLED = 'false'
  assert.equal((await f.upload(owner, value)).status, 403)
  assert.equal((await f.board(value.gameId)).entries.length, 1)
  f.env.APP_ENV = 'preview'
  assert.equal((await f.request('/api/v1/physics-replays')).status, 503)
  f.env.APP_ENV = 'local'
  assert.equal((await f.request('/api/v1/physics-replays')).status, 503)
})

test('moderator validation checks the published points and cost against the immutable replay payload', async t => {
  const f = await fixture(); t.after(() => f.db.close())
  const owner = await f.player(), moderator = await f.player(true)
  const game = physicsReplayGames[3]
  await f.upload(owner, gameRecord(game, 'normal'))
  const row = (await f.board(game.metadata.id)).entries[0], detail = await f.detail(row.id)
  const path = '/api/v1/physics-replays/' + row.id + '/validation'
  const report = { payloadHash: detail.payloadHash, versionKey: detail.versionKey, validation: 'validated' }
  for (const field of ['points', 'cost']) {
    f.db.database.prepare('UPDATE physics_replays SET ' + field + ' = ' + field + ' + 1 WHERE id = ?').run(row.id)
    assert.equal((await f.request(path, moderator, report)).status, 400)
    assert.equal((await f.request(path, moderator, { ...report, validation: 'invalidated' })).status, 200)
    assert.equal((await f.detail(row.id)).entry.validation, 'invalidated')
    f.db.database.prepare('UPDATE physics_replays SET ' + field + ' = ' + field + ' - 1 WHERE id = ?').run(row.id)
  }
  assert.equal((await f.request(path, moderator, report)).status, 200)
})

test('unverified physics clears count once in normal player totals, periods and profiles, independently of replay retention', async t => {
  const f = await fixture(); t.after(() => f.db.close())
  const user = await f.player()
  await f.db.prepare("UPDATE players SET avatar_url = 'https://cdn.discordapp.com/embed/avatars/0.png' WHERE id = ?").bind(user.id).run()
  const first = record(0)
  const responses = await Promise.all([f.upload(user, first), f.upload(user, first)])
  assert(responses.every(r => r.status === 200))
  assert.equal((await f.board()).entries[0].player.avatarUrl, 'https://cdn.discordapp.com/embed/avatars/0.png')
  assert.equal((await f.board()).entries[0].validation, 'unverified')
  const second = record(1)
  await f.upload(user, second)
  await f.upload(user, record(2, 'hard'))
  const statistics = f.db.database.prepare('SELECT * FROM player_statistics WHERE player_id = ?').get(user.id)!
  assert.equal(statistics.lifetime_games, 3)
  assert.equal(statistics.lifetime_low, (74 + 73 + 102) * 10)
  assert.equal(statistics.skill_units, 1020)
  assert.equal(statistics.extended_units, (74 + 102) * 10)
  assert.equal(f.db.database.prepare('SELECT COUNT(*) n FROM physics_replays').get()!.n, 2)
  assert.equal(f.db.database.prepare('SELECT COUNT(*) n FROM player_bests').get()!.n, 10)
  const receipt = f.db.database.prepare('SELECT * FROM submissions WHERE client_run_id = ?').get(first.runId)!
  assert(!String(receipt.record_json).includes('shots'))
  assert.equal(JSON.parse(String(receipt.record_json)).details.cost, 1)
  await f.db.prepare('DELETE FROM physics_replays').run()
  assert.equal((await f.upload(user, first)).status, 200)
  assert.equal(f.db.database.prepare('SELECT lifetime_games FROM player_statistics WHERE player_id = ?').get(user.id)!.lifetime_games, 3)
  const changed = structuredClone(first); changed.details.shots[0].release.x++
  assert.equal((await f.upload(user, changed)).status, 409)
  const profile = await (await f.request(`/api/v1/players/${user.id}`)).json() as { statistics: { lifetimePoints: string; skillLevel: string } }
  assert.equal(profile.statistics.lifetimePoints, '249')
  assert.equal(profile.statistics.skillLevel, '102')
  assert.equal((await f.request('/api/v1/runs', user, { gameId: first.gameId, difficultyId: 'normal', scoringVersion: 6, authorizationVersion: 1, antiCheatVersion: 1 })).status, 400)
  assert.throws(() => f.db.database.prepare("UPDATE submissions SET physics_version = 'forged'").run(), /configuration cannot change/)
})

test('invalidation removes regular points and validation restores them once without undoing explicit score moderation', async t => {
  const f = await fixture(); t.after(() => f.db.close())
  const user = await f.player(), moderator = await f.player(true)
  await f.upload(user, record(1))
  await f.upload(user, record(0))
  const row = (await f.board()).entries[0], detail = await f.detail(row.id)
  const input = { payloadHash: detail.payloadHash, versionKey: detail.versionKey, validation: 'invalidated' }
  const path = `/api/v1/physics-replays/${row.id}/validation`
  for (let i = 0; i < 2; i++) assert.equal((await f.request(path, moderator, input)).status, 200)
  let stats = f.db.database.prepare('SELECT * FROM player_statistics WHERE player_id = ?').get(user.id)!
  assert.equal(stats.lifetime_games, 1)
  assert.equal(stats.lifetime_low, 730)
  assert.equal(stats.skill_units, 730)
  for (let i = 0; i < 2; i++) assert.equal((await f.request(path, moderator, { ...input, validation: 'validated' })).status, 200)
  stats = f.db.database.prepare('SELECT * FROM player_statistics WHERE player_id = ?').get(user.id)!
  assert.equal(stats.lifetime_games, 2)
  assert.equal(stats.lifetime_low, 1470)
  assert.equal(stats.skill_units, 740)
  assert.equal((await f.request('/api/v1/admin/submissions', moderator, { id: row.id, action: 'delete-score', confirm: 'delete-score', reason: 'Explicit score exclusion' })).status, 200)
  assert.equal((await f.request(path, moderator, { ...input, validation: 'validated' })).status, 200)
  assert.equal(f.db.database.prepare('SELECT review_status FROM submissions WHERE id = ?').get(row.id)!.review_status, 'rejected')
})

test('physics version changes reset current bests without losing lifetime history or allowing old best fallbacks', async t => {
  const f = await fixture(); t.after(() => f.db.close())
  const user = await f.player()
  const old = record()
  await f.upload(user, old)
  await f.db.prepare("UPDATE profile_scoring SET physics_version = 'future-level' WHERE game_id = ?").bind(old.gameId).run()
  let stats = f.db.database.prepare('SELECT * FROM player_statistics WHERE player_id = ?').get(user.id)!
  assert.equal(stats.lifetime_games, 1)
  assert.equal(stats.lifetime_low, 740)
  assert.equal(stats.skill_units, 0)
  assert.equal(f.db.database.prepare('SELECT COUNT(*) n FROM player_bests').get()!.n, 0)
  const compact = JSON.stringify({ completedAt: old.completedAt })
  await f.db.prepare(`INSERT INTO submissions(id,ticket_id,player_id,client_run_id,game_id,difficulty_id,scoring_version,points,accepted_at,record_json,payload_hash,impure,review_status,physics_version)
    VALUES ('future','future-ticket',?,'future-run',?,'normal',6,30,? ,?,'future-hash',0,'accepted','future-level')`).bind(user.id, old.gameId, Date.now(), compact).run()
  await f.db.prepare("UPDATE submissions SET review_status = 'rejected' WHERE id = 'future'").run()
  assert.equal(f.db.database.prepare('SELECT COUNT(*) n FROM player_bests').get()!.n, 0, 'Old higher score cannot become a current best')
  stats = f.db.database.prepare('SELECT * FROM player_statistics WHERE player_id = ?').get(user.id)!
  assert.equal(stats.lifetime_games, 1)
  assert.equal(stats.skill_units, 0)
  assert.deepEqual(f.db.database.prepare('PRAGMA foreign_key_check').all(), [])
})

test('retrying an evicted invalidated clear cannot revive its replay or its player points', async t => {
  const f = await fixture(); t.after(() => f.db.close())
  const user = await f.player(), moderator = await f.player(true)
  const value = record()
  await f.upload(user, value)
  const row = (await f.board()).entries[0], detail = await f.detail(row.id)
  assert.equal((await f.request(`/api/v1/physics-replays/${row.id}/validation`, moderator, { payloadHash: detail.payloadHash, versionKey: detail.versionKey, validation: 'invalidated' })).status, 200)
  await f.db.prepare('DELETE FROM physics_replays WHERE id = ?').bind(row.id).run()
  const retry = await f.upload(user, value)
  assert.equal(retry.status, 200)
  assert.deepEqual(await retry.json(), { retained: false, counted: false })
  assert.equal((await f.board()).entries.length, 0)
  assert.equal(f.db.database.prepare('SELECT lifetime_games FROM player_statistics WHERE player_id = ?').get(user.id)!.lifetime_games, 0)
})

test('points migration preserves existing history and credits retained unverified replays with current-version and moderation boundaries', async t => {
  const db = new LocalDatabase(); t.after(() => db.close())
  const directory = new URL('../migrations/', import.meta.url)
  for (const name of readdirSync(directory).filter(n => n.endsWith('.sql') && n < '0019').sort()) db.database.exec(readFileSync(new URL(name, directory), 'utf8'))
  db.database.exec("INSERT INTO players(id,display_name,created_at,updated_at) VALUES ('preserve','Preserved',1,1)")
  db.database.exec("INSERT INTO deletion_receipts VALUES ('deleted-player',1,2678400001)")
  db.database.exec(`INSERT INTO submissions(id,ticket_id,player_id,client_run_id,game_id,difficulty_id,scoring_version,points,accepted_at,record_json,payload_hash,impure,review_status)
    VALUES ('original','original-ticket','preserve','original-run','speed-spam','normal',2,20,1000,'{"completedAt":"2026-10-15T00:00:00.000Z"}','original-hash',0,'accepted')`)
  const original = db.database.prepare("SELECT * FROM submissions WHERE id = 'original'").get()
  const bests = db.database.prepare('SELECT * FROM player_bests ORDER BY period').all()
  const profiles = db.database.prepare('SELECT * FROM player_profiles').all()
  const receipts = db.database.prepare('SELECT * FROM deletion_receipts').all()
  const inserts = [
    { value: record(), version: await physicsVersionKey(), validation: 'unverified', label: 'current' },
    { value: record(0, 'hard'), version: 'old-level', validation: 'unverified', label: 'old' },
    { value: record(0, 'pieman'), version: await physicsVersionKey(), validation: 'invalidated', label: 'invalid' },
    { value: gameRecord(physicsReplayGames[1], 'normal'), version: await physicsVersionKey(physicsReplayGames[1].metadata.id), validation: 'unverified', label: 'deleted' },
    { value: gameRecord(physicsReplayGames[2], 'normal'), version: await physicsVersionKey(physicsReplayGames[2].metadata.id), validation: 'unverified', label: 'tampered' },
  ]
  for (const r of inserts) db.database.prepare(`INSERT INTO physics_replays(id,player_id,game_id,difficulty_id,version_key,client_run_id,points,cost,completed_at,accepted_at,record_json,payload_hash,validation)
    VALUES (?,'preserve',?,?,?,?,?,?,?,?,?,?,?)`).run(r.label, r.value.gameId, r.value.difficultyId, r.version, r.value.runId, r.value.score + (r.label === 'tampered' ? 1 : 0), r.value.details.cost!, r.value.completedAt, 2000, canonical(r.value), await hash(canonical(r.value)), r.validation)
  db.database.exec("INSERT INTO moderation_actions(id,action,reason,created_at) VALUES ('physics-replay:deleted','delete-replay-state','Preserve deletion',1)")
  const replays = db.database.prepare('SELECT * FROM physics_replays ORDER BY id').all()
  db.database.exec(readFileSync(new URL('0019_physics_points.sql', directory), 'utf8'))
  const { physics_version, ...after } = db.database.prepare("SELECT * FROM submissions WHERE id = 'original'").get()!
  assert.equal(physics_version, null)
  assert.deepEqual(after, { ...original })
  assert.deepEqual(db.database.prepare("SELECT * FROM player_bests WHERE game_id = 'speed-spam' ORDER BY period").all(), bests)
  assert.deepEqual(db.database.prepare('SELECT * FROM player_profiles').all(), profiles)
  assert.deepEqual(db.database.prepare('SELECT * FROM deletion_receipts').all(), receipts)
  assert.deepEqual(db.database.prepare('SELECT * FROM physics_replays ORDER BY id').all(), replays)
  const stats = db.database.prepare("SELECT * FROM player_statistics WHERE player_id = 'preserve'").get()!
  assert.equal(stats.lifetime_games, 3)
  assert.equal(stats.lifetime_low, (20 + 74 + 104) * 10)
  assert.equal(stats.skill_units, (20 + 74) * 10)
  assert.equal(stats.extended_units, (20 + 74) * 10)
  assert.equal(db.database.prepare("SELECT review_status FROM submissions WHERE id = 'invalid'").get()!.review_status, 'rejected')
  assert.equal(db.database.prepare("SELECT review_status FROM submissions WHERE id = 'deleted'").get()!.review_status, 'hidden')
  assert.equal(db.database.prepare("SELECT COUNT(*) n FROM submissions WHERE id = 'tampered'").get()!.n, 0)
  assert.equal(db.database.prepare('SELECT COUNT(*) n FROM discord_record_events').get()!.n, 0)
  assert.deepEqual(db.database.prepare('PRAGMA foreign_key_check').all(), [])
  assert.equal(db.database.prepare('PRAGMA quick_check').get()!.quick_check, 'ok')
})

test('ordinary shots remain current across the optional explosion addition, but changed levels and physics do not', () => {
  for (const game of physicsReplayGames) for (const difficulty of ['normal', 'hard', 'pieman'] as const) {
    const value = gameRecord(game, difficulty)
    delete value.details.setup.settings.explosionModel
    const original = canonical(value)
    assert(game.currentRecord(value), game.metadata.id + '/' + difficulty)
    assert.equal(canonical(value), original, 'Compatibility must not rewrite replay inputs')
    for (const mutate of [
      (r: GameRecord) => { r.details.setup.level.blocks[0].x++ },
      (r: GameRecord) => { r.details.setup.settings.gravity++ },
      (r: GameRecord) => { r.details.setup.settings.massMultipliers = [1, 1, 1, 1, 1, 1, 1] },
      (r: GameRecord) => { r.details.engineVersion = 'old' },
      (r: GameRecord) => { r.details.physicsRevision = 99 },
      (r: GameRecord) => { r.scoringVersion++ },
    ]) { const changed = structuredClone(value); mutate(changed); assert(!game.currentRecord(changed)) }
    value.details.setup.settings.explosionModel = 1
    value.details.shots[0].explosive = true
    assert(!game.currentRecord(value), 'Changed explosion strength still needs original physics')
  }
})

test('compatible replay versions share a current Top 10, preserve original evidence and remain validatable', async t => {
  const f = await fixture(); t.after(() => f.db.close())
  const owner = await f.player(), moderator = await f.player(true)
  const value = record(1)
  delete value.details.setup.settings.explosionModel
  const [current, ordinary] = await compatiblePhysicsVersions()
  const text = canonical(value), payloadHash = await hash(text), now = Date.now()
  f.db.database.prepare(`INSERT INTO submissions(id,ticket_id,player_id,client_run_id,game_id,difficulty_id,scoring_version,points,accepted_at,record_json,payload_hash,impure,review_status,physics_version)
    VALUES ('11111111-1111-4111-8111-111111111111','compatible-ticket',?,?,?,'normal',6,?,?,?, ?,0,'accepted',?)`)
    .run(owner.id, value.runId, value.gameId, value.score, now, text, payloadHash, ordinary)
  f.db.database.prepare(`INSERT INTO physics_replays(id,player_id,game_id,difficulty_id,version_key,client_run_id,points,cost,completed_at,accepted_at,record_json,payload_hash,old_since)
    VALUES ('11111111-1111-4111-8111-111111111111',?,?,'normal',?,?,?,?,?,?,?,?,NULL)`)
    .run(owner.id, value.gameId, ordinary, value.runId, value.score, value.details.cost!, value.completedAt, now, text, payloadHash)
  const id = '11111111-1111-4111-8111-111111111111'
  const receipt = f.db.database.prepare('SELECT * FROM submissions WHERE id=?').get(id)
  const board = await f.board()
  assert.equal(board.versionKey, current)
  assert.equal(board.entries[0].oldVersion, false)
  assert.equal(board.oldEntries.length, 0)
  assert.equal(f.db.database.prepare('SELECT old_since FROM physics_replays WHERE id=?').get(id)!.old_since, null)
  const detail = await f.detail(id)
  assert.equal(detail.versionKey, ordinary)
  assert.equal(detail.payloadHash, payloadHash)
  assert.deepEqual(detail.record, value)
  assert.equal(detail.entry.oldVersion, false)
  const report = { payloadHash, versionKey: ordinary, validation: 'validated' }
  assert.equal((await f.request(`/api/v1/physics-replays/${id}/validation`, moderator, report)).status, 200)
  assert.equal((await f.upload(owner, record(2))).status, 200)
  assert.equal((await f.board()).entries.length, 1)
  assert.equal((await f.board()).entries[0].id, id, 'Worse new replay must not displace the old better clear')
  assert.equal(f.db.database.prepare('SELECT COUNT(*) n FROM physics_replays').get()!.n, 1)
  await prunePhysicsReplays(f.env, now + 8 * 86400000)
  assert.equal(f.db.database.prepare('SELECT COUNT(*) n FROM physics_replays').get()!.n, 1)
  assert.deepEqual(f.db.database.prepare('SELECT * FROM submissions WHERE id=?').get(id), receipt)
  // Rejecting the current winner must fall back to a compatible ordinary clear.
  assert.equal((await f.upload(owner, record(0))).status, 200)
  const winner = (await f.board()).entries[0]
  const evidence = await f.detail(winner.id)
  assert.equal((await f.request(`/api/v1/physics-replays/${winner.id}/validation`, moderator, { payloadHash: evidence.payloadHash, versionKey: evidence.versionKey, validation: 'invalidated' })).status, 200)
  assert.equal(f.db.database.prepare('SELECT skill_units FROM player_statistics WHERE player_id=?').get(owner.id)!.skill_units, 730)
})

test('compatibility migration restores unchanged level points without altering original receipts, replays or lifetime history', async t => {
  const db = new LocalDatabase(); t.after(() => db.close())
  const directory = new URL('../migrations/', import.meta.url)
  for (const name of readdirSync(directory).filter(n => n.endsWith('.sql') && n < '0020').sort()) db.database.exec(readFileSync(new URL(name, directory), 'utf8'))
  db.database.exec("INSERT INTO players(id,display_name,created_at,updated_at) VALUES ('preserve','Preserved',1,1)")
  db.database.exec("INSERT INTO deletion_receipts VALUES ('deleted-player',1,2678400001)")
  for (const [index, game] of physicsReplayGames.entries()) {
    const value = gameRecord(game, 'normal')
    delete value.details.setup.settings.explosionModel
    const version = (await compatiblePhysicsVersions(value.gameId))[1]
    const text = canonical(value), payloadHash = await hash(text)
    db.database.prepare(`INSERT INTO submissions(id,ticket_id,player_id,client_run_id,game_id,difficulty_id,scoring_version,points,accepted_at,record_json,payload_hash,impure,review_status,physics_version)
      VALUES (?,?,'preserve',?,?,'normal',?,?,1000,?,?,0,'accepted',?)`)
      .run('legacy-'+index, 'ticket-'+index, value.runId, value.gameId, value.scoringVersion, value.score, text, payloadHash, version)
    db.database.prepare(`INSERT INTO physics_replays(id,player_id,game_id,difficulty_id,version_key,client_run_id,points,cost,completed_at,accepted_at,record_json,payload_hash,old_since)
      VALUES (?,'preserve',?,'normal',?,?,?,?,?,1000,?,?,1000)`)
      .run('legacy-'+index, value.gameId, version, value.runId, value.score, value.details.cost!, value.completedAt, text, payloadHash)
  }
  db.database.exec(`INSERT INTO submissions(id,ticket_id,player_id,client_run_id,game_id,difficulty_id,scoring_version,points,accepted_at,record_json,payload_hash,impure,review_status,physics_version)
    VALUES ('old-layout','old-ticket','preserve','old-run','physics-eliminate-basic','hard',6,100,1000,'{}','old-hash',0,'accepted','unrelated-old-layout')`)
  const originals = db.database.prepare('SELECT * FROM submissions ORDER BY id').all()
  const replays = db.database.prepare('SELECT * FROM physics_replays ORDER BY id').all()
  const profiles = db.database.prepare('SELECT * FROM player_profiles').all()
  const receipts = db.database.prepare('SELECT * FROM deletion_receipts').all()
  const before = db.database.prepare("SELECT * FROM player_statistics WHERE player_id='preserve'").get()!
  assert.equal(before.skill_units, 0)
  db.database.exec(readFileSync(new URL('0020_eliminate_compatible_versions.sql', directory), 'utf8'))
  assert.deepEqual(db.database.prepare('SELECT * FROM submissions ORDER BY id').all(), originals)
  assert.deepEqual(db.database.prepare('SELECT * FROM physics_replays ORDER BY id').all().map(r => ({ ...r })), replays.map(r => ({ ...r, old_since: null })))
  assert.deepEqual(db.database.prepare('SELECT * FROM player_profiles').all(), profiles)
  assert.deepEqual(db.database.prepare('SELECT * FROM deletion_receipts').all(), receipts)
  const after = db.database.prepare("SELECT * FROM player_statistics WHERE player_id='preserve'").get()!
  for (const key of ['lifetime_games', 'lifetime_high', 'lifetime_low']) assert.equal(after[key], before[key])
  const expected = physicsReplayGames.reduce((sum, game) => sum + game.recordPoints(gameRecord(game, 'normal')) * 10, 0)
  assert.equal(after.skill_units, expected)
  assert.equal(after.extended_units, expected)
  assert.equal(db.database.prepare("SELECT COUNT(*) n FROM player_bests WHERE submission_id='old-layout'").get()!.n, 0)
  for (const game of physicsReplayGames) {
    const [current, ordinary] = await compatiblePhysicsVersions(game.metadata.id)
    assert(db.database.prepare('SELECT 1 FROM physics_compatible_versions WHERE game_id=? AND physics_version=? AND current_version=?').get(game.metadata.id, ordinary, current))
  }
  db.database.exec("UPDATE profile_scoring SET physics_version='future-level' WHERE game_id='physics-eliminate-basic'")
  assert.equal(db.database.prepare("SELECT COUNT(*) n FROM player_bests WHERE game_id='physics-eliminate-basic'").get()!.n, 0)
  assert.throws(() => db.database.exec("UPDATE submissions SET physics_version='changed' WHERE id='legacy-0'"), /cannot change/)
  assert.deepEqual(db.database.prepare('PRAGMA foreign_key_check').all(), [])
  assert.equal(db.database.prepare('PRAGMA quick_check').get()!.quick_check, 'ok')
})
