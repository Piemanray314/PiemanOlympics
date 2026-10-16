import { evidenceFixture } from '../tooling/evidenceFixture.ts'
import { initialState as flexibilityInitial, matches as flexibilityMatches, transition as flexibilityTransition } from '../src/games/focus/flexibility/logic.ts'
import { result as flexibilityResult } from '../src/games/focus/flexibility/records.ts'
import { initialState as shotInitial, transition as shotTransition } from '../src/games/physics/shot-basic/logic.ts'
import { result as shotResult } from '../src/games/physics/shot-basic/records.ts'
import { initialState as advancedInitial, transition as advancedTransition } from '../src/games/physics/shot-advanced/logic.ts'
import { result as advancedResult } from '../src/games/physics/shot-advanced/records.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { tabAuthenticationProof } from '../worker/tabAuthentication.ts'
import { applyMigrations } from '../tooling/migrations.ts'
import { LocalDatabase } from '../tooling/sqlite.ts'
import { createWorker } from '../worker/index.ts'
import { hash, randomToken } from '../worker/security.ts'
import { reviewStatus, submissionFlags, validateSubmission } from '../worker/games.ts'
import { periodBounds } from '../worker/leaderboards.ts'
import type { Env } from '../worker/platform.ts'
import type { RunRecord } from '../src/types/records.ts'
import { unityScore } from '../src/games/speed/unity/logic.ts'
import { AUTHORIZATION_VERSION, AUTHORIZATION_READY_MS } from '../src/data/rankedAuthorization.ts'
import { minimumRunDuration } from '../worker/runDuration.ts'
import { finalScore } from '../src/games/speed/unique/logic.ts'
import { reactionAwardTenths, finalScore as reactionFinalScore } from '../src/games/reaction/simple/logic.ts'

function unity(boards = 10, mode = 'normal'): RunRecord {
  return { runId: crypto.randomUUID(), gameId: 'speed-unity', difficultyId: mode, scoringVersion: 2, completedAt: new Date().toISOString(), score: unityScore(boards, mode as 'normal', 2), details: { boardsCompleted: boards, squaresToggled: boards * 100, durationMs: 40000 } }
}
async function fixture() {
  const db = new LocalDatabase()
  applyMigrations(db.database)
  const env: Env = { APP_ENV: 'local', DB: db, PUBLIC_ORIGIN: 'http://localhost:8787', LOCAL_DEVELOPMENT: 'true', SUBMISSIONS_ENABLED: 'true' }
  const app = createWorker({ discord: {
    authorizationUrl: (state, callback) => `${callback}?state=${state}&code=identity-a`,
    identify: async code => ({ subject: code, displayName: `Player ${code}`, avatarUrl: null }),
  } })
  async function player(moderator = false) {
    const id = crypto.randomUUID()
    const token = randomToken()
    const csrf = randomToken()
    const now = Date.now()
    await db.prepare('INSERT INTO players(id, display_name, created_at, updated_at) VALUES (?, ?, ?, ?)').bind(id, 'Test player', now, now).run()
    await db.prepare('INSERT INTO player_identities(id, player_id, provider_key, provider_subject, linked_at) VALUES (?, ?, ?, ?, ?)').bind(crypto.randomUUID(), id, 'discord', moderator ? 'local-moderator-fixture' : id, now).run()
    await db.prepare('INSERT INTO sessions(token_hash, player_id, csrf_token, created_at, last_active_at, expires_at, authenticated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(await hash(token), id, csrf, now, now, now + 604800000, now).run()
    return { id, token, csrf, authenticatedAt: now, reauth: await tabAuthenticationProof(await hash(token), now) }
  }
  async function request(path: string, method = 'GET', input?: unknown, user?: Awaited<ReturnType<typeof player>>, extra?: Record<string, string>) {
    if (path === '/api/v1/runs') input = { authorizationVersion: AUTHORIZATION_VERSION, antiCheatVersion: 1, ...input as object }
    const response = await app.fetch(new Request(`${env.PUBLIC_ORIGIN}${path}`, { method,
      headers: { Origin: env.PUBLIC_ORIGIN, 'Content-Type': 'application/json', ...(user ? { Cookie: `po_local_session=${user.token}`, 'X-CSRF-Token': user.csrf, 'X-Reauthentication-Token': user.reauth } : {}), ...extra },
      ...(input === undefined ? {} : { body: JSON.stringify(input) }),
    }), env)
    const data = response.headers.get('Content-Type')?.includes('json') ? await response.json() as Record<string, unknown> : null
    return { response, data }
  }
  async function authorize(ticketId: unknown, record: RunRecord, user: Awaited<ReturnType<typeof player>>) {
    assert.equal((await request('/api/v1/runs/claim', 'POST', { ticketId }, user)).response.status, 200)
    // Disposable SQLite fixture advances ticket age without waiting through
    // physical gameplay. Real elapsed validation is exercised separately below.
    await db.prepare('UPDATE run_tickets SET anti_cheat_version = 0, issued_at = ? WHERE id = ?').bind(Date.now() - minimumRunDuration(record) - 10, ticketId).run()
  }
  async function submit(record: RunRecord, user: Awaited<ReturnType<typeof player>>) {
    const issued = await request('/api/v1/runs', 'POST', { gameId: record.gameId, difficultyId: record.difficultyId, scoringVersion: record.scoringVersion }, user)
    assert.equal(issued.response.status, 201)
    await authorize(issued.data!.ticketId, record, user)
    const input = { ticketId: issued.data!.ticketId, record }
    return { input, ...await request('/api/v1/submissions', 'POST', input, user) }
  }
  async function submitCurrent(record: RunRecord, user: Awaited<ReturnType<typeof player>>) {
    const issued = await request('/api/v1/runs', 'POST', { gameId: record.gameId, difficultyId: record.difficultyId, scoringVersion: record.scoringVersion }, user)
    assert.equal(issued.response.status, 201)
    await authorize(issued.data!.ticketId, record, user)
    await db.prepare('UPDATE run_tickets SET anti_cheat_version = 1 WHERE id = ?').bind(issued.data!.ticketId).run()
    const input = { ticketId: issued.data!.ticketId, record }
    const saved = await request('/api/v1/submissions', 'POST', input, user)
    return { input, ...saved }
  }
  return { db, env, app, player, request, submit, authorize, submitCurrent }
}
const boardPath = '/api/v1/leaderboards?gameId=speed-unity&difficultyId=normal&scoringVersion=2&period=all-time'

test('Shot Advanced validates raw collisions in every mode, preserves points, strips extra fields and retries once', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const user = await f.player()
  for (const difficulty of ['normal', 'hard', 'pieman'] as const) {
    const initialBalls = [{ x: 0.64332, y: 0.629775 }, { x: 1.147414, y: 0.343254 }, { x: 0.943103, y: 0.427265 }, { x: 0.430412, y: 0.590468 }]
    let s = { ...advancedTransition({ ...advancedInitial, difficulty }, { type: 'start', now: 0, area: { width: 1.5, height: 1 } }), balls: initialBalls, initialBalls }
    s = advancedTransition(s, { type: 'shoot', now: 100, drag: { x: -0.350131, y: 0.40288 } })
    s = advancedTransition(s, { type: 'tick', now: 3000 })
    for (const now of [3500, 6500, 9500]) {
      s = advancedTransition(s, { type: 'shoot', now, drag: { x: 0.001, y: 0 } })
      s = advancedTransition(s, { type: 'tick', now: now + 2500 })
    }
    assert.equal(s.phase, 'final')
    assert.equal(s.lives, 0)
    const raw = advancedResult(s)
    const record = { ...raw, runId: crypto.randomUUID(), completedAt: new Date().toISOString(), antiCheatVersion: 1 as const }
    const submitted = await f.submitCurrent(record, user)
    assert.equal(submitted.response.status, 201, JSON.stringify(submitted.data))
    assert.equal(record.score, difficulty === 'normal' ? 3 : difficulty === 'hard' ? 5 : 0)
    assert.deepEqual(submissionFlags(record), [])
    assert.deepEqual((await f.request('/api/v1/submissions', 'POST', submitted.input, user)).data, submitted.data)
    const stored = f.db.database.prepare('SELECT record_json FROM submissions WHERE id = ?').get(String(submitted.data!.submissionId))
    assert.deepEqual(JSON.parse(String(stored!.record_json)).details, record.details)
    const withExtras = { ...record, details: { ...record.details, privateText: 'discard', initialBalls: initialBalls.map(p => ({ ...p, extra: 'discard' })) } }
    assert(!JSON.stringify(validateSubmission(withExtras)).includes('discard'))
    const forged = structuredClone(record)
    forged.details.shots[1].atMs = 101
    assert.throws(() => validateSubmission(forged))
    assert.equal((await f.request(`/api/v1/leaderboards?gameId=${record.gameId}&difficultyId=${difficulty}&scoringVersion=${record.scoringVersion}&period=all-time`)).response.status, 200)
  }
})

test('Flexibility and Shot submit all difficulties, retain raw fields, reject forged trajectories and retry idempotently', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const user = await f.player()
  for (const difficulty of ['normal', 'hard', 'pieman'] as const) {
    let flex = flexibilityTransition({ ...flexibilityInitial, difficulty }, { type: 'start', now: 0 }, () => 0.5)
    for (let i = 0; i < 40; i++) flex = flexibilityTransition(flex, { type: 'input', now: (i + 1) * 200, cardId: flex.cardId, answer: flexibilityMatches(flex.card, difficulty), position: [i % 5, i] }, () => 0.5)
    flex = flexibilityTransition(flex, { type: 'tick', now: 20000 })
    let shot = shotTransition({ ...shotInitial, difficulty }, { type: 'start', now: 0, area: { width: 1.5, height: 1 } }, () => 0.5)
    for (let i = 0; i < 8; i++) {
      shot = shotTransition(shot, { type: 'shoot', now: i * 3000 + 10, drag: { x: 0.45, y: 0.25 } })
      shot = shotTransition(shot, { type: 'tick', now: i * 3000 + 2500 }, () => 0.5)
    }
    for (const raw of [flexibilityResult(flex), shotResult(shot)]) {
      const record = { ...raw, runId: crypto.randomUUID(), completedAt: new Date().toISOString(), antiCheatVersion: 1 as const }
      const submitted = await f.submitCurrent(record, user)
      assert.equal(submitted.response.status, 201, JSON.stringify(submitted.data))
      assert.deepEqual((await f.request('/api/v1/submissions', 'POST', submitted.input, user)).data, submitted.data)
      const stored = f.db.database.prepare('SELECT record_json FROM submissions WHERE id = ?').get(String(submitted.data!.submissionId))
      assert.deepEqual(JSON.parse(String(stored!.record_json)).details, record.details)
      assert.equal((await f.request(`/api/v1/leaderboards?gameId=${record.gameId}&difficultyId=${difficulty}&scoringVersion=1&period=all-time`)).response.status, 200)
      const forged = structuredClone(record)
      forged.score += 0.1
      assert.throws(() => validateSubmission(forged))
    }
  }
})

test('public activity uses accepted ledger events, strips private fields and remains stable on duplicate submissions', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const first = await f.player()
  const second = await f.player()
  const a = await f.submit(unity(10), first)
  const b = await f.submit(unity(12), second)
  const c = await f.submit(unity(5), first)
  assert.equal(c.response.status, 201)
  const feed = await f.request('/api/v1/activity')
  assert.equal(feed.response.status, 200)
  assert.equal(feed.response.headers.get('Cache-Control'), 'no-store')
  const records = feed.data!.records as { id: string; gameRank: number }[]
  assert.deepEqual(new Set(records.map(r => r.id)), new Set([a.data!.submissionId, b.data!.submissionId]))
  assert(records.every(r => r.gameRank === 1))
  assert(!JSON.stringify(feed.data).includes('payload_hash'))
  assert(!JSON.stringify(feed.data).includes('record_json'))
  assert(!JSON.stringify(feed.data).includes('session_hash'))
  for (const user of [undefined, first]) {
    const recent = await f.request('/api/v1/recent-runs', 'GET', undefined, user)
    assert.equal(recent.response.status, 200)
    assert.equal(recent.response.headers.get('Cache-Control'), 'no-store')
    assert.equal(recent.response.headers.get('Content-Type'), 'application/json')
    assert.deepEqual(recent.data, feed.data)
  }
  assert.deepEqual((await f.request('/api/v1/submissions', 'POST', c.input, first)).data, c.data)
  assert.deepEqual((await f.request('/api/v1/activity')).data, feed.data)
})

test('both Home feed routes preserve host, preview, read-rate and anonymous write protections', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const paths = ['/api/v1/recent-runs', '/api/v1/activity']
  for (const path of paths) {
    assert.equal((await f.request(path, 'POST', {})).response.status, 401)
    assert.equal((await f.app.fetch(new Request('https://unexpected.example' + path), {
      ...f.env, APP_ENV: 'staging', PUBLIC_ORIGIN: 'https://stage.example', LOCAL_DEVELOPMENT: 'false',
    })).status, 403)
    assert.equal((await f.app.fetch(new Request(f.env.PUBLIC_ORIGIN + path), { ...f.env, APP_ENV: 'preview' })).status, 503)
  }
  await f.db.prepare('INSERT INTO rate_counters(bucket_key, window_start, count) VALUES (?, ?, 180)')
    .bind('read:' + await hash('local'), Math.floor(Date.now() / 60000) * 60000).run()
  for (const path of paths) assert.equal((await f.request(path)).response.status, 429)
})

test('current tickets reject missing evidence and policy downgrade without consuming a valid retry', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const user = await f.player()
  const { record } = await evidenceFixture('speed/spam')
  const issued = await f.request('/api/v1/runs', 'POST', { gameId: record.gameId, difficultyId: record.difficultyId, scoringVersion: record.scoringVersion }, user)
  await f.authorize(issued.data!.ticketId, record, user)
  await f.db.prepare('UPDATE run_tickets SET anti_cheat_version = 1 WHERE id = ?').bind(issued.data!.ticketId).run()
  for (const invalid of [{ ...record, telemetry: undefined }, { ...record, antiCheatVersion: undefined }]) {
    assert.equal((await f.request('/api/v1/submissions', 'POST', { ticketId: issued.data!.ticketId, record: invalid }, user)).response.status, 400)
    assert.equal((await f.db.prepare('SELECT COUNT(*) n FROM submissions').first<{ n: number }>())!.n, 0)
  }
  const input = { ticketId: issued.data!.ticketId, record }
  const saved = await f.request('/api/v1/submissions', 'POST', input, user)
  assert.equal(saved.response.status, 201)
  assert.deepEqual((await f.request('/api/v1/submissions', 'POST', input, user)).data, saved.data)
})

test('every new collector submits server-validated evidence in all difficulties, without trusting client flags', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  for (const game of ['speed/match-remove', 'speed/spam', 'speed/rotation', 'speed/alternate', 'speed/compare', 'aim/speed-aim', 'aim/precision', 'aim/range', 'aim/tracking', 'memory/numbers', 'memory/position', 'memory/grid', 'memory/absolution', 'focus/cups', 'color/imposter', 'timing/basic', 'timing/stopwatch', 'timing/metronome']) {
    const user = await f.player()
    for (const mode of ['normal', 'hard', 'pieman']) {
      const { record } = await evidenceFixture(game, mode)
      record.flags = ['likely-cheated']
      const saved = await f.submitCurrent(record, user)
      assert.equal(saved.response.status, 201, `${game}/${mode}: ${saved.data?.error}`)
      assert.deepEqual((await f.request('/api/v1/submissions', 'POST', saved.input, user)).data, saved.data)
      const row = await f.db.prepare('SELECT record_json FROM submissions WHERE id = ?').bind(saved.data!.submissionId).first<{ record_json: string }>()
      assert.deepEqual(JSON.parse(row!.record_json).telemetry, record.telemetry)
      assert.equal(JSON.parse(row!.record_json).flags, undefined)
    }
  }
})

test('Position triples retroactively flag all relevant runs, retain receipt hashes and honor moderator tag clearing', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const user = await f.player()
  const moderator = await f.player(true)
  const inputs = []
  for (let i = 0; i < 3; i++) {
    const { record } = await evidenceFixture('memory/position')
    const saved = await f.submitCurrent(record, user)
    assert.equal(saved.response.status, 201)
    inputs.push(saved)
  }
  assert.equal((await f.db.prepare('SELECT lifetime_games FROM player_statistics WHERE player_id = ?').bind(user.id).first<{ lifetime_games: number }>())!.lifetime_games, 3)
  const rows = await f.db.prepare('SELECT behavior_flags FROM submissions WHERE player_id = ?').bind(user.id).all<{ behavior_flags: string }>()
  assert.equal(rows.results.length, 3)
  assert(rows.results.every(r => r.behavior_flags === '["suspicious"]'))
  assert.deepEqual((await f.request('/api/v1/submissions', 'POST', inputs[0].input, user)).data, inputs[0].data)
  const queue = await f.request('/api/v1/admin/submissions?status=accepted&flag=suspicious', 'GET', undefined, moderator)
  assert.equal((queue.data!.submissions as unknown[]).length, 3)
  await f.request('/api/v1/admin/submissions', 'POST', { id: inputs[0].data!.submissionId, action: 'mark-clean', reason: 'Reviewed telemetry' }, moderator)
  const cleaned = await f.request('/api/v1/admin/submissions?status=accepted&flag=suspicious', 'GET', undefined, moderator)
  assert.equal((cleaned.data!.submissions as unknown[]).length, 2)
  assert.equal((await f.db.prepare('SELECT COUNT(*) n FROM run_evidence').first<{ n: number }>())!.n, 3)
})

test('concurrent perfect Timing runs flag both once; retries are stable and evidence failure rolls back the ledger', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const user = await f.player()
  const records = await Promise.all([evidenceFixture('timing/metronome'), evidenceFixture('timing/metronome')])
  const saved = await Promise.all(records.map(({ record }) => f.submitCurrent(record, user)))
  assert(saved.every(r => r.response.status === 201))
  const rows = await f.db.prepare('SELECT behavior_flags FROM submissions WHERE player_id = ?').bind(user.id).all<{ behavior_flags: string }>()
  assert(rows.results.every(r => r.behavior_flags === '["suspicious"]'))
  assert.equal((await f.db.prepare('SELECT COUNT(*) n FROM run_evidence').first<{ n: number }>())!.n, 2)
  const retries = await Promise.all(Array.from({ length: 6 }, () => f.request('/api/v1/submissions', 'POST', saved[0].input, user)))
  assert(retries.every(r => r.response.status === 200))
  assert.equal((await f.db.prepare('SELECT COUNT(*) n FROM run_evidence').first<{ n: number }>())!.n, 2)
  f.db.database.exec(`CREATE TRIGGER fail_evidence BEFORE INSERT ON run_evidence BEGIN SELECT RAISE(ABORT, 'test evidence failure'); END;`)
  const failed = await f.submitCurrent((await evidenceFixture('timing/metronome')).record, user)
  assert.equal(failed.response.status, 503)
  assert.equal((await f.db.prepare('SELECT COUNT(*) n FROM submissions').first<{ n: number }>())!.n, 2)
})

test('ranked claims are atomic, idempotent, session-bound and cannot reset issuance time', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const user = await f.player()
  const other = await f.player()
  const issued = await f.request('/api/v1/runs', 'POST', { gameId: 'speed-unity', difficultyId: 'normal', scoringVersion: 2 }, user)
  assert.equal(issued.data!.authorizationVersion, 1)
  assert.ok(Number(issued.data!.readyForMs) <= AUTHORIZATION_READY_MS)
  const input = { ticketId: issued.data!.ticketId }
  const original = await f.db.prepare('SELECT issued_at FROM run_tickets WHERE id = ?').bind(input.ticketId).first<{ issued_at: number }>()
  assert.equal((await f.request('/api/v1/runs/claim', 'POST', input, other)).response.status, 409)
  assert.equal((await f.request('/api/v1/runs/claim', 'POST', input, user, { 'X-CSRF-Token': 'bad' })).response.status, 403)
  assert.equal((await f.request('/api/v1/runs/claim', 'POST', input, user, { Origin: 'https://evil.example' })).response.status, 403)
  const claims = await Promise.all(Array.from({ length: 8 }, () => f.request('/api/v1/runs/claim', 'POST', input, user)))
  assert.ok(claims.every(r => r.response.status === 200))
  assert.equal(new Set(claims.map(r => r.data!.claimedAt)).size, 1)
  assert.equal((await f.db.prepare('SELECT issued_at FROM run_tickets WHERE id = ?').bind(input.ticketId).first<{ issued_at: number }>())!.issued_at, original!.issued_at)
  await f.db.prepare('UPDATE run_tickets SET anti_cheat_version = 0, issued_at = ? WHERE id = ?').bind(Date.now() - AUTHORIZATION_READY_MS - 10, input.ticketId).run()
  const retry = await f.request('/api/v1/runs/claim', 'POST', input, user)
  assert.equal(retry.response.status, 200)
  assert.equal(retry.data!.claimedAt, claims[0].data!.claimedAt)
  await f.db.prepare('UPDATE run_tickets SET expires_at = 0 WHERE id = ?').bind(input.ticketId).run()
  assert.equal((await f.request('/api/v1/runs/claim', 'POST', input, user)).response.status, 409)
})

test('unclaimed and expired authorizations fail; premature submissions never consume a receipt', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const user = await f.player()
  const record = unity()
  const issue = () => f.request('/api/v1/runs', 'POST', { gameId: record.gameId, difficultyId: 'normal', scoringVersion: 2 }, user)
  assert.equal((await f.request('/api/v1/runs', 'POST', { gameId: record.gameId, difficultyId: 'normal', scoringVersion: 2, authorizationVersion: 0 }, user)).response.status, 409)
  const expired = await issue()
  await f.db.prepare('UPDATE run_tickets SET anti_cheat_version = 0, issued_at = ? WHERE id = ?').bind(Date.now() - AUTHORIZATION_READY_MS - 1, expired.data!.ticketId).run()
  assert.equal((await f.request('/api/v1/runs/claim', 'POST', { ticketId: expired.data!.ticketId }, user)).response.status, 409)
  const issued = await issue()
  const input = { ticketId: issued.data!.ticketId, record }
  assert.equal((await f.request('/api/v1/submissions', 'POST', input, user)).response.status, 409)
  assert.equal((await f.request('/api/v1/runs/claim', 'POST', { ticketId: input.ticketId }, user)).response.status, 200)
  const premature = await f.request('/api/v1/submissions', 'POST', input, user)
  assert.equal(premature.response.status, 400)
  assert.match(String(premature.data!.error), /minimum possible duration/)
  assert.equal((await f.db.prepare('SELECT COUNT(*) n FROM submissions').first<{ n: number }>())!.n, 0)
  await f.db.prepare('UPDATE run_tickets SET anti_cheat_version = 0, issued_at = ? WHERE id = ?').bind(Date.now() - 40000, input.ticketId).run()
  const valid = await f.request('/api/v1/submissions', 'POST', input, user)
  assert.equal(valid.response.status, 201)
  await f.db.prepare('DELETE FROM run_tickets WHERE id = ?').bind(input.ticketId).run()
  assert.deepEqual((await f.request('/api/v1/submissions', 'POST', input, user)).data, valid.data)
  assert.equal((await f.request('/api/v1/submissions', 'POST', { ...input, record: unity(11) }, user)).response.status, 409)
})

test('legacy outstanding tickets retain compatibility but the API never issues new legacy tickets', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const user = await f.player()
  const ticketId = crypto.randomUUID()
  const record = unity()
  const now = Date.now()
  await f.db.prepare(`INSERT INTO run_tickets(id, player_id, session_hash, game_id, difficulty_id, scoring_version, issued_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(ticketId, user.id, await hash(user.token), record.gameId, record.difficultyId, record.scoringVersion, now, now + 86400000).run()
  const row = await f.db.prepare('SELECT authorization_version, claimed_at FROM run_tickets WHERE id = ?').bind(ticketId).first()
  assert.deepEqual({ ...row }, { authorization_version: 0, claimed_at: null })
  assert.equal((await f.request('/api/v1/submissions', 'POST', { ticketId, record }, user)).response.status, 201)
  assert.equal((await f.request('/api/v1/runs/claim', 'POST', { ticketId }, user)).response.status, 409)
})

test('all Color difficulties submit validated runs once and strip extra raw fields', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const user = await f.player()
  for (const name of ['imposter', 'replicate', 'lightness', 'mixing']) {
    const logic = await import(new URL(`../src/games/color/${name}/logic.ts`, import.meta.url).href)
    const records = await import(new URL(`../src/games/color/${name}/records.ts`, import.meta.url).href)
    for (const difficulty of ['normal', 'hard', 'pieman']) {
      let state = logic.transition(logic.initialState(difficulty), { type: 'start', now: 0 }, () => 0.5)
      if (name === 'imposter') state = logic.transition(state, { type: 'tick', now: 30000 })
      else {
        let now = 0
        for (let round = 0; round < 5; round++) {
          now += name === 'replicate' ? difficulty === 'normal' ? 3000 : 4000 : 1
          state = logic.transition(state, { type: 'submit', round, now }, () => 0.5)
          state = logic.transition(state, { type: 'continue', round, now }, () => 0.5)
        }
      }
      assert.equal(state.phase, 'final')
      const record = { ...records.result(state), runId: crypto.randomUUID(), completedAt: new Date().toISOString() }
      record.details.extra = 'discard this unapproved text'
      const clean = validateSubmission(record)
      assert(!Object.hasOwn(clean.details as object, 'extra'))
      const submitted = await f.submit(record, user)
      assert.equal(submitted.response.status, 201)
      assert.equal((await f.request('/api/v1/submissions', 'POST', submitted.input, user)).response.status, 200)
      assert.equal((await f.request('/api/v1/leaderboards?' + new URLSearchParams({ gameId: record.gameId, difficultyId: difficulty, scoringVersion: String(record.scoringVersion), period: 'all-time' }))).response.status, 200)
    }
  }
  assert.equal(f.db.database.prepare('SELECT COUNT(*) n FROM submissions').get()!.n, 12)
})

test('all Focus modes accept complete runs once and expose only their public result fields', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const user = await f.player()
  for (const name of ['jumble', 'cups', 'counting']) {
    const logic = await import(new URL(`../src/games/focus/${name}/logic.ts`, import.meta.url).href)
    const records = await import(new URL(`../src/games/focus/${name}/records.ts`, import.meta.url).href)
    for (const difficulty of ['normal', 'hard', 'pieman']) {
      let state = logic.transition({ ...logic.initialState, difficulty }, { type: 'start', now: 0 })
      if (name === 'jumble') {
        state = logic.transition(state, { type: 'input', now: 4000, id: difficulty === 'normal' ? 1 : 2, round: 0 })
        state = logic.transition(state, { type: 'tick', now: 5000 })
      } else if (name === 'cups') {
        state = logic.transition(state, { type: 'tick', now: 100000 })
        const target = state.asked === 'gray' ? state.gray : state.red
        state = logic.transition(state, { type: 'input', now: 100001, id: target === 0 ? 1 : 0, round: 0 })
        state = logic.transition(state, { type: 'tick', now: 101251 })
      } else {
        state = logic.transition(state, { type: 'answer', value: state.correct, now: 3000 })
        state = logic.transition(state, { type: 'tick', now: 8000 })
        assert.equal(state.cleared, 1)
        assert.equal(state.automaticRounds, 1)
        state = logic.transition(state, { type: 'tick', now: 16000 })
      }
      assert.equal(state.phase, 'final')
      const record = { ...records.result(state), runId: crypto.randomUUID(), completedAt: new Date().toISOString(), impure: true }
      const saved = await f.submit(record, user)
      assert.equal(saved.response.status, 201, `${name}/${difficulty}`)
      assert.deepEqual((await f.request('/api/v1/submissions', 'POST', saved.input, user)).data, saved.data)
      const board = await f.request(`/api/v1/leaderboards?gameId=focus-${name}&difficultyId=${difficulty}&scoringVersion=${record.scoringVersion}`)
      const entry = (board.data!.entries as { tags: string[]; details?: unknown }[])[0]
      assert.deepEqual(entry.tags, ['impure'])
      assert.equal(entry.details, undefined)
    }
  }
  const profile = await f.request('/api/v1/me', 'GET', undefined, user)
  assert.equal((profile.data!.player as { statistics: { lifetimeGames: string } }).statistics.lifetimeGames, '9')
})

test('all four Memory games submit complete records in every difficulty and update statistics once', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const user = await f.player()
  let total = 0
  for (const name of ['numbers', 'position', 'grid', 'absolution']) {
    const logic = await import(new URL(`../src/games/memory/${name}/logic.ts`, import.meta.url).href)
    const records = await import(new URL(`../src/games/memory/${name}/records.ts`, import.meta.url).href)
    for (const difficulty of ['normal', 'hard', 'pieman']) {
      let state = logic.transition({ ...logic.initialState, difficulty }, { type: 'start', now: 0, area: { width: 1.5, height: 1 } })
      if (name === 'numbers') state = logic.transition(state, { type: 'confirm', now: difficulty === 'normal' ? 3000 : 6000 })
      if (name === 'position') {
        state = logic.transition(state, { type: 'recall', now: 1 })
        state.targets.forEach((point: unknown, i: number) => { state = logic.transition(state, { type: 'input', now: 2 + i, point }) })
        state = logic.transition(state, { type: 'continue', now: 100 })
      }
      if (name === 'grid') {
        state = logic.transition(state, { type: 'tick', now: 3000 })
        const wrong = Array.from({ length: 16 }, (_, i) => i).filter(i => !state.targets.includes(i)).slice(0, 3)
        wrong.forEach((cell, i) => { state = logic.transition(state, { type: 'input', now: 3100 + i, cell, board: 0 }) })
        state = logic.transition(state, { type: 'continue', now: 3200 })
      }
      if (name === 'absolution') {
        state = logic.transition(state, { type: 'recall', now: 10000, random: () => 0 })
        for (let cell = 0; cell < state.tiles.length; cell++) state = logic.transition(state, { type: 'input', now: 11000 + cell, cell, target: cell, random: () => 0 })
      }
      assert.equal(state.phase, 'final', `${name}/${difficulty}`)
      const record = { ...records.result(state), runId: crypto.randomUUID(), completedAt: new Date().toISOString(), impure: true }
      assert.equal(records.validateRecord(record), true, `${name}/${difficulty}`)
      const saved = await f.submit(record, user)
      assert.equal(saved.response.status, 201)
      const replay = await f.request('/api/v1/submissions', 'POST', saved.input, user)
      assert.deepEqual(replay.data, saved.data)
      const board = await f.request(`/api/v1/leaderboards?gameId=memory-${name}&difficultyId=${difficulty}&scoringVersion=${record.scoringVersion}`)
      assert.deepEqual((board.data!.entries as { tags: string[] }[])[0].tags, ['impure'])
      total += record.score
    }
  }
  const profile = await f.request('/api/v1/me', 'GET', undefined, user)
  const stats = (profile.data!.player as { statistics: { lifetimeGames: string; lifetimePoints: string } }).statistics
  assert.equal(stats.lifetimeGames, '12')
  assert.equal(Number(stats.lifetimePoints), Math.round(total * 10) / 10)
})

test('impossible score attempts are rejected, privately flagged once, ticket-bound and absent from statistics', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const user = await f.player()
  const other = await f.player()
  const moderator = await f.player(true)
  const record = unity()
  const issued = await f.request('/api/v1/runs', 'POST', { gameId: record.gameId, difficultyId: record.difficultyId, scoringVersion: record.scoringVersion }, user)
  const input = { ticketId: issued.data!.ticketId, record: { ...record, score: -1, impure: true } }
  assert.equal((await f.request('/api/v1/submissions', 'POST', input, other)).response.status, 400)
  assert.equal((await f.db.prepare("SELECT COUNT(*) n FROM moderation_actions WHERE action = 'likely-cheated-attempt'").first<{ n: number }>())!.n, 0)
  for (let i = 0; i < 2; i++) {
    const failed = await f.request('/api/v1/submissions', 'POST', input, user)
    assert.equal(failed.response.status, 400)
    assert.match(String(failed.data!.error), /Likely Cheated/)
  }
  assert.equal((await f.db.prepare('SELECT COUNT(*) n FROM submissions').first<{ n: number }>())!.n, 0)
  assert.equal((await f.request('/api/v1/admin/run-attempts', 'GET', undefined, user)).response.status, 403)
  const attempts = (await f.request('/api/v1/admin/run-attempts', 'GET', undefined, moderator)).data!.attempts as { reason: string }[]
  assert.equal(attempts.length, 1)
  assert.deepEqual(JSON.parse(attempts[0].reason).flags, ['likely-cheated', 'impure'])
  await f.authorize(issued.data!.ticketId, record, user)
  const valid = await f.request('/api/v1/submissions', 'POST', { ...input, record }, user)
  assert.equal(valid.response.status, 201)
  const capped = { ...record, gameId: 'memory-grid', scoringVersion: 1, score: 97 }
  const capTicket = await f.request('/api/v1/runs', 'POST', { gameId: capped.gameId, difficultyId: 'normal', scoringVersion: 1 }, user)
  assert.equal((await f.request('/api/v1/submissions', 'POST', { ticketId: capTicket.data!.ticketId, record: capped }, user)).response.status, 400)
  assert.equal((await f.db.prepare('SELECT COUNT(*) n FROM submissions').first<{ n: number }>())!.n, 1)
})

test('server flags are authoritative, stored together and discoverable for manual rejection', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const user = await f.player()
  const moderator = await f.player(true)
  const saved = await f.submit({ ...unity(200), impure: true, flags: [] }, user)
  const row = await f.db.prepare('SELECT run_flags FROM submissions WHERE id = ?').bind(saved.data!.submissionId).first<{ run_flags: string }>()
  assert.deepEqual(JSON.parse(row!.run_flags), ['likely-cheated', 'suspicious', 'impure'])
  const flagged = await f.request('/api/v1/admin/submissions?status=accepted&flagged=true', 'GET', undefined, moderator)
  assert.equal((flagged.data!.submissions as unknown[]).length, 1)
  const low = await f.submit({ ...unity(), flags: ['likely-cheated'] }, user)
  const lowRow = await f.db.prepare('SELECT run_flags FROM submissions WHERE id = ?').bind(low.data!.submissionId).first<{ run_flags: string }>()
  assert.deepEqual(JSON.parse(lowRow!.run_flags), [])
  const board = await f.request(boardPath)
  assert.deepEqual((board.data!.entries as { tags: string[] }[])[0].tags, ['likely-cheated', 'suspicious', 'impure'])
})

test('production bootstrap serves guests without Discord secrets and blocks submissions without blocking account management', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const user = await f.player()
  const origin = 'https://olympics.piemanray314.com'
  const env: Env = { ...f.env, APP_ENV: 'production', PUBLIC_ORIGIN: origin, LOCAL_DEVELOPMENT: 'false', SUBMISSIONS_ENABLED: 'false',
    ASSETS: { fetch: async () => new Response('site assets') },
  }
  const app = createWorker()
  const request = (path: string, method = 'GET', input?: unknown, signedIn = false) => app.fetch(new Request(`${origin}${path}`, {
    method,
    headers: { Origin: origin, 'Content-Type': 'application/json', ...(signedIn ? { Cookie: `__Host-po_session=${user.token}`, 'X-CSRF-Token': user.csrf, 'X-Reauthentication-Token': user.reauth } : {}) },
    ...(input === undefined ? {} : { body: JSON.stringify(input) }),
  }), env)
  assert.equal(await (await request('/')).text(), 'site assets')
  const guest = await (await request('/api/v1/me')).json() as Record<string, unknown>
  assert.equal(guest.player, null)
  assert.equal(guest.discordConfigured, false)
  assert.equal(guest.submissionsEnabled, false)
  assert.equal((await request(boardPath)).status, 200)
  assert.equal((await request('/auth/discord/start', 'POST', { purpose: 'login' })).status, 503)
  assert.equal((await f.db.prepare('SELECT COUNT(*) AS n FROM oauth_transactions').first<{ n: number }>())!.n, 0)
  assert.equal((await request('/api/v1/me', 'GET', undefined, true)).status, 200)
  assert.equal((await request('/api/v1/runs', 'POST', { gameId: 'speed-unity', difficultyId: 'normal', scoringVersion: 2 }, true)).status, 503)
  assert.equal((await request('/api/v1/submissions', 'POST', { ticketId: crypto.randomUUID(), record: unity() }, true)).status, 503)
  for (const table of ['run_tickets', 'submissions']) assert.equal((await f.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())!.n, 0)
  assert.equal((await request('/api/v1/me/settings', 'PATCH', { automaticSubmissionEnabled: false }, true)).status, 200)
  const wrongHost = await app.fetch(new Request('https://piemanolympics.piemanray.workers.dev/api/v1/me'), {
    ...env, DB: { prepare: () => { throw new Error('Alternate host accessed D1') }, batch: async () => { throw new Error('Alternate host accessed D1') } },
  })
  assert.equal(wrongHost.status, 403)
  assert.equal((await request('/api/v1/me', 'DELETE', { confirm: 'delete-account' }, true)).status, 200)
  assert.equal((await request('/api/v1/me', 'GET', undefined, true)).status, 200)
  assert.equal((await (await request('/api/v1/me', 'GET', undefined, true)).json() as { player: unknown }).player, null)
})

test('uncapped Unity/Unique flag thresholds are strict and valid high scores still count in every difficulty', () => {
  for (const mode of ['normal', 'hard', 'pieman']) {
    for (const boards of [0, 1, 55, 75, 108, 1000]) {
      const a = unity(boards, mode)
      assert.equal(validateSubmission(a).score, a.score)
      assert.equal(reviewStatus(a), 'accepted')
      assert.deepEqual(submissionFlags(a), a.score > 100 ? ['likely-cheated', 'suspicious'] : a.score > 80 ? ['suspicious'] : [])
      const b = { ...a, gameId: 'speed-unique', score: finalScore(boards, 0, mode as 'normal', 2), details: { boardsCompleted: boards, wrongAnswers: 0, durationMs: 40000 } }
      assert.equal(validateSubmission(b).score, b.score)
      assert.equal(reviewStatus(b), 'accepted')
      assert.deepEqual(submissionFlags(b), b.score > 250 ? ['likely-cheated', 'suspicious'] : b.score > 150 ? ['suspicious'] : [])
    }
  }
  const exact = unity(75, 'hard')
  assert.equal(exact.score, 150)
  assert.equal(reviewStatus(exact), 'accepted')
  assert.throws(() => validateSubmission({ ...unity(), score: 14.1 }))
  assert.throws(() => validateSubmission({ ...unity(), score: -1 }))
  assert.throws(() => validateSubmission({ ...unity(), tags: ['suspicious'] }))
  assert.throws(() => validateSubmission({ ...unity(), scoringVersion: 99 }))
  const minimal = unity()
  assert.deepEqual(validateSubmission({ ...minimal, details: { ...minimal.details as object, note: 'Unnecessary client text' } }).details, minimal.details)
})

test('flagged accepted receipts are idempotent, concurrent and conflict safe', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const user = await f.player()
  const record = unity(200)
  const ticket = await f.request('/api/v1/runs', 'POST', { gameId: record.gameId, difficultyId: 'normal', scoringVersion: 2 }, user)
  await f.authorize(ticket.data!.ticketId, record, user)
  const input = { ticketId: ticket.data!.ticketId, record }
  const requests = await Promise.all(Array.from({ length: 10 }, () => f.request('/api/v1/submissions', 'POST', input, user)))
  assert.ok(requests.every(value => [200, 201].includes(value.response.status)))
  assert.ok(requests.every(value => value.data!.status === 'accepted'))
  assert.equal(new Set(requests.map(value => value.data!.submissionId)).size, 1)
  assert.equal(new Set(requests.map(value => value.data!.acceptedAt)).size, 1)
  assert.equal((await f.db.prepare('SELECT COUNT(*) AS n FROM submissions').first<{ n: number }>())!.n, 1)
  assert.equal((await f.request('/api/v1/submissions', 'POST', { ...input, record: unity(201) }, user)).response.status, 409)
  const other = await f.player()
  assert.equal((await f.request('/api/v1/submissions', 'POST', input, other)).response.status, 409)
  const accepted = await f.submit(unity(), user)
  const retry = await f.request('/api/v1/submissions', 'POST', accepted.input, user)
  assert.deepEqual(retry.data, accepted.data)
})

test('flagged scores count normally until manual rejection; moderation keeps original timestamps and fallback scores', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const user = await f.player()
  const moderator = await f.player(true)
  const low = await f.submit(unity(10), user)
  const high = await f.submit(unity(200), user)
  const original = await f.db.prepare('SELECT * FROM submissions WHERE id = ?').bind(high.data!.submissionId).first()
  const entries = async () => (await f.request(boardPath)).data!.entries as { points: number; acceptedAt: string; tags: string[] }[]
  assert.deepEqual((await entries()).map(value => value.points), [280])
  assert.equal((await f.request('/api/v1/admin/submissions', 'POST', { id: high.data!.submissionId, action: 'approve', reason: 'Reviewed' }, user)).response.status, 403)
  assert.equal((await f.request('/api/v1/admin/submissions', 'POST', { id: high.data!.submissionId, action: 'approve', reason: 'Reviewed' }, moderator)).response.status, 200)
  const approved = await entries()
  assert.equal(approved[0].points, 280)
  assert.equal(approved[0].acceptedAt, high.data!.acceptedAt)
  assert.deepEqual(approved[0].tags, ['likely-cheated', 'suspicious'])
  const updated = await f.db.prepare('SELECT * FROM submissions WHERE id = ?').bind(high.data!.submissionId).first()
  assert.deepEqual(updated, original)
  assert.equal((await f.request('/api/v1/submissions', 'POST', high.input, user)).data!.status, 'accepted')
  await f.request('/api/v1/admin/submissions', 'POST', { id: high.data!.submissionId, action: 'reject', reason: 'Rejected' }, moderator)
  assert.deepEqual((await entries()).map(value => value.points), [14])
  assert.equal((await f.request('/api/v1/submissions', 'POST', high.input, user)).data!.status, 'rejected')
  await f.request('/api/v1/admin/submissions', 'POST', { id: low.data!.submissionId, action: 'hide', reason: 'Hidden' }, moderator)
  assert.equal((await entries()).length, 0)
})

test('all games use points, acceptance time and submission ID; raw reaction metrics do not break ties', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const a = await f.player()
  const b = await f.player()
  const c = await f.player()
  const rows = [await f.submit(unity(10), a), await f.submit(unity(10), b), await f.submit(unity(9), c)]
  // Fixtures isolate ordering from wall-clock resolution and UUID randomness.
  await f.db.prepare('UPDATE submissions SET accepted_at = 1000 WHERE id = ?').bind(rows[0].data!.submissionId).run()
  await f.db.prepare('UPDATE submissions SET accepted_at = 2000 WHERE id = ?').bind(rows[1].data!.submissionId).run()
  const entries = (await f.request(boardPath)).data!.entries as { player: { id: string }; points: number }[]
  assert.deepEqual(entries.map(row => row.player.id), [a.id, b.id, c.id])
  const publicJson = JSON.stringify((await f.request(boardPath)).data)
  assert.ok(!publicJson.includes('record_json') && !publicJson.includes('moderation_flag') && !publicJson.includes('payload_hash'))
  const reaction = (ms: number): RunRecord => {
    const rounds = Array.from({ length: 5 }, () => ({ reactionMs: ms, awardTenths: reactionAwardTenths(ms, 'normal', 4), penaltyPoints: 0 }))
    return { ...unity(), gameId: 'reaction-simple', scoringVersion: 4, score: reactionFinalScore(rounds), details: { rounds, averageMs: ms } }
  }
  const slow = reaction(100)
  const fast = reaction(50)
  assert.equal(slow.score, fast.score)
  const slowResult = await f.submit(slow, a)
  const fastResult = await f.submit(fast, b)
  await f.db.prepare('UPDATE submissions SET accepted_at = 1000 WHERE id = ?').bind(slowResult.data!.submissionId).run()
  await f.db.prepare('UPDATE submissions SET accepted_at = 2000 WHERE id = ?').bind(fastResult.data!.submissionId).run()
  const reactionPath = '/api/v1/leaderboards?gameId=reaction-simple&difficultyId=normal&scoringVersion=4&period=all-time'
  assert.deepEqual(((await f.request(reactionPath)).data!.entries as { player: { id: string } }[]).map(row => row.player.id), [a.id, b.id])
  await f.db.prepare('UPDATE submissions SET accepted_at = 1000 WHERE id = ?').bind(fastResult.data!.submissionId).run()
  const expected = [slowResult, fastResult].sort((x, y) => String(x.data!.submissionId).localeCompare(String(y.data!.submissionId)))
    .map(x => x === slowResult ? a.id : b.id)
  assert.deepEqual(((await f.request(reactionPath)).data!.entries as { player: { id: string } }[]).map(row => row.player.id), expected)
})

test('period filtering chooses the best eligible run inside the period and approvals keep the original period', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const user = await f.player()
  const moderator = await f.player(true)
  const older = await f.submit(unity(200), user)
  const current = await f.submit(unity(10), user)
  const yesterday = periodBounds('daily', Date.now()).start - 1
  await f.db.prepare('UPDATE submissions SET accepted_at = ? WHERE id = ?').bind(yesterday, older.data!.submissionId).run()
  await f.request('/api/v1/admin/submissions', 'POST', { id: older.data!.submissionId, action: 'approve', reason: 'Reviewed' }, moderator)
  const daily = (await f.request(boardPath.replace('all-time', 'daily'))).data!.entries as { points: number }[]
  assert.deepEqual(daily.map(row => row.points), [14])
  assert.deepEqual(((await f.request(boardPath)).data!.entries as { points: number }[]).map(row => row.points), [280])
  assert.equal((await f.db.prepare('SELECT accepted_at FROM submissions WHERE id = ?').bind(older.data!.submissionId).first<{ accepted_at: number }>())!.accepted_at, yesterday)
  assert.equal(current.response.status, 201)
})

test('provider linking keeps the internal player ID, refuses takeover and cannot unlink the last login', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const provider = { authorizationUrl: (state: string, callback: string) => `${callback}?state=${state}&code=new-subject`, identify: async (code: string) => ({ subject: code, displayName: 'Linked', avatarUrl: null }) }
  const app = createWorker({ discord: provider, example: provider })
  const user = await f.player()
  const other = await f.player()
  async function link(providerKey: string, subject: string) {
    const headers = { Origin: f.env.PUBLIC_ORIGIN, Cookie: `po_local_session=${user.token}`, 'X-CSRF-Token': user.csrf, 'X-Reauthentication-Token': user.reauth, 'Content-Type': 'application/json' }
    const start = await app.fetch(new Request(`${f.env.PUBLIC_ORIGIN}/auth/${providerKey}/start`, { method: 'POST', headers, body: JSON.stringify({ purpose: 'link' }) }), f.env)
    assert.equal(start.status, 200)
    const callback = new URL((await start.json() as { url: string }).url)
    callback.searchParams.set('code', subject)
    return app.fetch(new Request(callback, { headers: { ...headers, Cookie: `${headers.Cookie}; ${start.headers.get('Set-Cookie')!.split(';')[0]}` } }), f.env)
  }
  assert.equal((await f.request('/api/v1/me/identities', 'DELETE', { provider: 'discord' }, user)).response.status, 409)
  assert.equal((await link('discord', other.id)).status, 409)
  assert.equal((await link('example', 'linked-identity')).status, 303)
  assert.equal((await f.db.prepare('SELECT player_id FROM player_identities WHERE provider_subject = ?').bind('linked-identity').first<{ player_id: string }>())!.player_id, user.id)
  assert.equal((await f.request('/api/v1/me/identities', 'DELETE', { provider: 'discord' }, user)).response.status, 200)
  assert.equal((await f.request('/api/v1/me/identities', 'DELETE', { provider: 'example' }, user)).response.status, 409)
})

test('CSRF, origin, expiry, opt-out, account suspension and rate limits fail safely', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const user = await f.player()
  const input = { gameId: 'speed-unity', difficultyId: 'normal', scoringVersion: 2 }
  assert.equal((await f.request('/api/v1/runs', 'POST', input)).response.status, 401)
  assert.equal((await f.request('/api/v1/runs', 'POST', input, user, { Origin: 'https://evil.example' })).response.status, 403)
  assert.equal((await f.request('/api/v1/runs', 'POST', input, user, { 'X-CSRF-Token': 'bad' })).response.status, 403)
  const issued = await f.request('/api/v1/runs', 'POST', input, user)
  await f.db.prepare('UPDATE run_tickets SET expires_at = 0 WHERE id = ?').bind(issued.data!.ticketId).run()
  assert.equal((await f.request('/api/v1/submissions', 'POST', { ticketId: issued.data!.ticketId, record: unity() }, user)).response.status, 409)
  await f.request('/api/v1/me/settings', 'PATCH', { automaticSubmissionEnabled: false }, user)
  assert.equal((await f.request('/api/v1/runs', 'POST', input, user)).response.status, 403)
  await f.request('/api/v1/me/settings', 'PATCH', { automaticSubmissionEnabled: true }, user)
  const statuses = []
  for (let i = 0; i < 31; i++) statuses.push((await f.request('/api/v1/runs', 'POST', input, user)).response.status)
  assert.equal(statuses.at(-1), 429)
  await f.db.prepare('UPDATE players SET status = ? WHERE id = ?').bind('suspended', user.id).run()
  assert.equal((await f.request('/api/v1/runs', 'POST', input, user)).response.status, 403)
})

test('UTC periods use calendar boundaries, Monday weeks and leap years', () => {
  const now = Date.parse('2024-02-29T23:59:59.999Z')
  assert.deepEqual(periodBounds('daily', now), { start: Date.parse('2024-02-29T00:00:00Z'), end: Date.parse('2024-03-01T00:00:00Z') })
  assert.deepEqual(periodBounds('weekly', now), { start: Date.parse('2024-02-26T00:00:00Z'), end: Date.parse('2024-03-04T00:00:00Z') })
  assert.deepEqual(periodBounds('monthly', now), { start: Date.parse('2024-02-01T00:00:00Z'), end: Date.parse('2024-03-01T00:00:00Z') })
  assert.throws(() => periodBounds('rolling', now))
})

test('OAuth creates/retrieves independent player identity, rotates sessions, binds state and rejects replay', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  async function login(code = 'identity-a') {
    const start = await f.request('/auth/discord/start', 'POST', { purpose: 'login' })
    assert.equal(start.response.status, 200)
    const callback = new URL(String(start.data!.url))
    callback.searchParams.set('code', code)
    const cookies = start.response.headers.get('Set-Cookie')!.split(';')[0]
    const response = await f.request(`${callback.pathname}${callback.search}`, 'GET', undefined, undefined, { Cookie: cookies })
    assert.equal(response.response.status, 303)
    return { response, callback, cookies }
  }
  const first = await login()
  const identities = await f.db.prepare('SELECT * FROM player_identities').all<{ player_id: string; provider_subject: string }>()
  assert.equal(identities.results.length, 1)
  assert.notEqual(identities.results[0].player_id, identities.results[0].provider_subject)
  assert.ok(first.response.response.headers.get('Set-Cookie')!.includes('HttpOnly'))
  assert.equal((await f.request(`${first.callback.pathname}${first.callback.search}`, 'GET', undefined, undefined, { Cookie: first.cookies })).response.status, 400)
  await login()
  assert.equal((await f.db.prepare('SELECT COUNT(*) AS n FROM players').first<{ n: number }>())!.n, 1)
  const start = await f.request('/auth/discord/start', 'POST', { purpose: 'login' })
  const callback = new URL(String(start.data!.url))
  assert.equal((await f.request(`${callback.pathname}${callback.search}`)).response.status, 400)
})

test('deletion cascades all live personal data and retains only bounded opaque recovery receipt', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const user = await f.player()
  const submitted = await f.submit(unity(200), user)
  const moderator = await f.player(true)
  await f.request('/api/v1/admin/submissions', 'POST', { id: submitted.data!.submissionId, action: 'reject', reason: 'Reviewed' }, moderator)
  await f.db.prepare('UPDATE sessions SET authenticated_at = 0 WHERE player_id = ?').bind(user.id).run()
  assert.equal((await f.request('/api/v1/me', 'DELETE', { confirm: 'delete-account' }, user)).response.status, 403)
  await f.db.prepare('UPDATE sessions SET authenticated_at = ? WHERE player_id = ?').bind(user.authenticatedAt, user.id).run()
  assert.equal((await f.request('/api/v1/me', 'DELETE', { confirm: 'delete-account' }, user)).response.status, 200)
  for (const table of ['player_identities', 'sessions', 'run_tickets', 'submissions']) {
    assert.equal((await f.db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE player_id = ?`).bind(user.id).first<{ n: number }>())!.n, 0)
  }
  assert.equal((await f.db.prepare('SELECT COUNT(*) AS n FROM moderation_actions WHERE target_player_id = ?').bind(user.id).first<{ n: number }>())!.n, 0)
  assert.ok(await f.db.prepare('SELECT player_id FROM deletion_receipts WHERE player_id = ?').bind(user.id).first())
  assert.equal((await f.request('/api/v1/me', 'GET', undefined, user)).data!.player, null)
})
