import assert from 'node:assert/strict'
import test from 'node:test'
import { tabAuthenticationProof } from '../worker/tabAuthentication.ts'
import { LocalDatabase } from '../tooling/sqlite.ts'
import { applyMigrations } from '../tooling/migrations.ts'
import { createWorker } from '../worker/index.ts'
import { defaultModerationReason, moderatorForAccount } from '../worker/moderators.ts'
import { cookieName, hash, randomToken } from '../worker/security.ts'
import type { Session } from '../worker/auth.ts'
import type { Env } from '../worker/platform.ts'

async function fixture(remoteOwner = false) {
  const db = new LocalDatabase()
  applyMigrations(db.database)
  const env: Env = { APP_ENV: 'local', DB: db, PUBLIC_ORIGIN: 'http://localhost:8787', LOCAL_DEVELOPMENT: 'true', SUBMISSIONS_ENABLED: 'true' }
  if (remoteOwner) Object.assign(env, { APP_ENV: 'staging', PUBLIC_ORIGIN: 'https://piemanolympics-staging.piemanray.workers.dev', LOCAL_DEVELOPMENT: 'false' })
  const app = createWorker()
  const player = async (moderator = false) => {
    const id = moderator && remoteOwner ? 'a0505c88-09d5-4636-bf11-c107fd960ec8' : crypto.randomUUID()
    const token = randomToken()
    const csrf = randomToken()
    const now = Date.now()
    await db.prepare('INSERT INTO players(id,display_name,created_at,updated_at) VALUES (?,?,?,?)').bind(id, 'Synthetic player', now, now).run()
    await db.prepare('INSERT INTO player_identities(id,player_id,provider_key,provider_subject,linked_at) VALUES (?,?,?,?,?)')
      .bind(crypto.randomUUID(), id, 'discord', moderator ? remoteOwner ? '459751049499115530' : 'local-moderator-fixture' : id, now).run()
    await db.prepare('INSERT INTO sessions(token_hash,player_id,csrf_token,created_at,last_active_at,expires_at,authenticated_at) VALUES (?,?,?,?,?,?,?)')
      .bind(await hash(token), id, csrf, now, now, now + 604800000, now).run()
    return { id, token, csrf, authenticatedAt: now, reauth: await tabAuthenticationProof(await hash(token), now) }
  }
  type User = Awaited<ReturnType<typeof player>>
  const request = async (path: string, user?: User, input?: unknown, extra?: Record<string, string>) => {
    const response = await app.fetch(new Request(env.PUBLIC_ORIGIN + path, {
      method: input === undefined ? 'GET' : 'POST',
      headers: { Origin: env.PUBLIC_ORIGIN, 'Content-Type': 'application/json', ...(user ? { Cookie: `${cookieName(env)}=${user.token}`, 'X-CSRF-Token': user.csrf, 'X-Reauthentication-Token': user.reauth } : {}), ...extra },
      ...(input === undefined ? {} : { body: JSON.stringify(input) }),
    }), env)
    return { status: response.status, data: await response.json() as Record<string, unknown> }
  }
  const seed = async (user: User, points: number, flags = '[]', impure = 0, acceptedAt = Date.now()) => {
    const id = crypto.randomUUID()
    const raw = JSON.stringify({ runId: crypto.randomUUID(), gameId: 'speed-unity', difficultyId: 'normal', scoringVersion: 2, completedAt: new Date().toISOString(), score: points, flags: JSON.parse(flags), impure: !!impure })
    await db.prepare(`INSERT INTO submissions(id,ticket_id,player_id,client_run_id,game_id,difficulty_id,scoring_version,points,accepted_at,record_json,payload_hash,impure,review_status,run_flags)
      VALUES (?,?,?,?, 'speed-unity','normal',2,?,?,?,?,?,'accepted',?)`)
      .bind(id, crypto.randomUUID(), user.id, crypto.randomUUID(), points, acceptedAt, raw, await hash(raw), impure, flags).run()
    return id
  }
  const moderator = await player(true)
  const owner = await player()
  const act = (id: string, action: string, extra: Record<string, unknown> = {}) => request('/api/v1/admin/submissions', moderator, { id, action, reason: 'Synthetic review', ...extra })
  const board = () => request('/api/v1/leaderboards?gameId=speed-unity&difficultyId=normal&scoringVersion=2&period=all-time')
  return { db, env, request, player, seed, moderator, owner, act, board }
}

test('moderator allowlist pins both environment account and verified identity; fixtures cannot grant remote access', () => {
  const remote = { APP_ENV: 'production', PUBLIC_ORIGIN: 'https://olympics.piemanray314.com' } as Env
  const owner = 'c58e61f9-370b-4c28-87c6-4919688dd0ad'
  const discord = '459751049499115530'
  assert.equal(moderatorForAccount(owner, discord, remote), true)
  assert.equal(moderatorForAccount(owner, 'someone-else', remote), false)
  assert.equal(moderatorForAccount('different-account', discord, remote), false)
  assert.equal(moderatorForAccount(owner, discord, { ...remote, APP_ENV: 'staging' }), false)
  assert.equal(moderatorForAccount('a0505c88-09d5-4636-bf11-c107fd960ec8', discord, { ...remote, APP_ENV: 'staging' }), true)
  for (const APP_ENV of ['production', 'staging', 'preview', undefined] as const) {
    assert.equal(moderatorForAccount('random', 'local-moderator-fixture', { ...remote, APP_ENV, LOCAL_DEVELOPMENT: 'true', PUBLIC_ORIGIN: 'http://localhost:8787' }), false)
  }
  assert.equal(moderatorForAccount('random', 'local-moderator-fixture', { ...remote, APP_ENV: 'local', LOCAL_DEVELOPMENT: 'true' }), false)
})

test('database grants, copied names and client roles never authorize admin reads or writes', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  await f.db.prepare('INSERT INTO moderator_grants(player_id) VALUES (?)').bind(f.owner.id).run()
  await f.db.prepare('UPDATE player_profiles SET username = ? WHERE player_id = ?').bind('Piemanray314', f.owner.id).run()
  const id = await f.seed(f.owner, 140, '["likely-cheated","suspicious"]')
  for (const path of ['/api/v1/admin/submissions', `/api/v1/admin/submissions?submissionId=${id}`, '/api/v1/admin/run-attempts', '/api/v1/admin/unknown']) {
    assert.equal((await f.request(path)).status, 401)
    assert.equal((await f.request(path, f.owner, undefined, { 'X-Moderator': 'true' })).status, 403)
  }
  assert.equal((await f.request('/api/v1/admin/submissions', f.owner, { id, action: 'mark-clean', reason: 'Spoof', moderator: true, playerId: f.moderator.id })).status, 403)
  const me = await f.request('/api/v1/me', f.owner)
  assert.equal((me.data.player as { moderator: boolean }).moderator, false)
  assert.equal((await f.request('/api/v1/admin/moderators', f.moderator, { id: f.owner.id, action: 'grant', reason: 'Cannot grant' })).status, 404)
  assert.equal((await f.request('/api/v1/admin/submissions', f.moderator, { id, action: 'mark-clean', reason: 'Review' }, { 'X-CSRF-Token': 'wrong' })).status, 403)
  assert.equal((await f.request('/api/v1/admin/submissions', f.moderator, { id, action: 'mark-clean', reason: 'Review' }, { Origin: 'https://other.example' })).status, 403)
  await f.db.prepare('UPDATE sessions SET authenticated_at = ? WHERE player_id = ?').bind(Date.now() - 600001, f.moderator.id).run()
  assert.equal((await f.act(id, 'mark-clean')).status, 403)
  await f.db.prepare("UPDATE players SET status = 'suspended' WHERE id = ?").bind(f.moderator.id).run()
  assert.equal((await f.request('/api/v1/admin/submissions', f.moderator)).status, 403)
  assert.equal((await f.db.prepare('SELECT COUNT(*) AS n FROM moderation_actions').first<{ n: number }>())!.n, 0)
})

test('only the pinned owner account receives the default moderation reason in its own environment', () => {
  for (const [environment, id] of [['production', 'c58e61f9-370b-4c28-87c6-4919688dd0ad'], ['staging', 'a0505c88-09d5-4636-bf11-c107fd960ec8']] as const) {
    const env = { APP_ENV: environment } as Env
    const current = { player_id: id, status: 'active', moderator: 1 } as Session
    assert.equal(defaultModerationReason(current, env), 'Decided by Piemanray314')
    assert.equal(defaultModerationReason({ ...current, moderator: 0 }, env), null)
    assert.equal(defaultModerationReason({ ...current, status: 'suspended' }, env), null)
    assert.equal(defaultModerationReason({ ...current, player_id: crypto.randomUUID() }, env), null)
    assert.equal(defaultModerationReason(current, { APP_ENV: 'local', LOCAL_DEVELOPMENT: 'true', PUBLIC_ORIGIN: 'http://localhost:8787' } as Env), null)
    assert.equal(defaultModerationReason(null, env), null)
  }
})

test('owner can clean and hold own scores with blank reasons; audits retain the default or custom reason', async t => {
  const f = await fixture(true)
  t.after(() => f.db.close())
  const id = await f.seed(f.moderator, 140, '["impure"]', 1)
  assert.equal((await f.request('/api/v1/me', f.moderator)).data.moderationDefaultReason, 'Decided by Piemanray314')
  assert.equal((await f.request('/api/v1/me', f.owner)).data.moderationDefaultReason, null)
  assert.equal((await f.act(id, 'mark-clean', { reason: '' })).status, 200)
  assert.equal((await f.act(id, 'hold-details', { reason: undefined })).status, 200)
  assert.equal((await f.act(id, 'release-details', { reason: '  Reviewed and released  ' })).status, 200)
  const audit = (await f.db.prepare('SELECT action,reason FROM moderation_actions WHERE submission_id = ? AND actor_id IS NOT NULL ORDER BY rowid').bind(id).all()).results
  assert.deepEqual(audit.map(({ action, reason }) => ({ action, reason })), [
    { action: 'mark-clean', reason: 'Decided by Piemanray314' },
    { action: 'hold-details', reason: 'Decided by Piemanray314' },
    { action: 'release-details', reason: 'Reviewed and released' },
  ])
  assert.equal((await f.act(id, 'restore-flags', { reason: null })).status, 400)
  assert.equal((await f.act(id, 'restore-flags', { reason: 'x'.repeat(301) })).status, 400)
  assert.equal((await f.request('/api/v1/admin/submissions', f.moderator, { id, action: 'restore-flags' }, { 'X-Reauthentication-Token': '' })).status, 403)
  await f.db.prepare("UPDATE player_identities SET provider_subject = 'not-the-owner' WHERE player_id = ?").bind(f.moderator.id).run()
  assert.equal((await f.act(id, 'restore-flags', { reason: '' })).status, 403)
})

test('other moderators still need a reason and cannot request the owner exception', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const id = await f.seed(f.owner, 140, '["suspicious"]')
  assert.equal((await f.request('/api/v1/me', f.moderator)).data.moderationDefaultReason, null)
  for (const reason of ['', ' ', undefined]) assert.equal((await f.act(id, 'mark-clean', { reason, moderationDefaultReason: 'Decided by Piemanray314' })).status, 400)
  assert.equal((await f.db.prepare('SELECT COUNT(*) AS n FROM moderation_actions').first<{ n: number }>())!.n, 0)
})

test('flag filters include legacy Impure and all saved tags while clean review preserves original evidence and points', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const id = await f.seed(f.owner, 140, '["likely-cheated","suspicious","impure"]', 1)
  await f.seed(f.owner, 14)
  await f.seed(f.owner, 0, '[]', 1)
  const before = await f.db.prepare('SELECT * FROM submissions WHERE id = ?').bind(id).first()
  for (const flag of ['any', 'suspicious', 'likely-cheated']) {
    const reply = await f.request('/api/v1/admin/submissions?status=all&flag=' + flag, f.moderator)
    assert.equal((reply.data.submissions as unknown[]).length, flag === 'any' ? 2 : 1)
  }
  assert.equal(((await f.request('/api/v1/admin/submissions?status=all&flag=impure', f.moderator)).data.submissions as unknown[]).length, 2)
  assert.equal((await f.act(id, 'mark-clean')).status, 200)
  assert.deepEqual(await f.db.prepare('SELECT * FROM submissions WHERE id = ?').bind(id).first(), before)
  assert.deepEqual(((await f.board()).data.entries as { tags: string[] }[])[0].tags, [])
  assert.equal(((await f.request('/api/v1/admin/submissions?status=accepted&flag=suspicious', f.moderator)).data.submissions as unknown[]).length, 0)
  const all = (await f.request('/api/v1/admin/submissions?status=accepted&flag=all', f.moderator)).data.submissions as { id: string; flags_cleared: number }[]
  assert.equal(all.find(row => row.id === id)!.flags_cleared, 1)
  assert.equal((await f.act(id, 'restore-flags')).status, 200)
  assert.deepEqual(((await f.board()).data.entries as { tags: string[] }[])[0].tags, ['likely-cheated', 'suspicious', 'impure'])
  assert.deepEqual(await f.db.prepare('SELECT * FROM submissions WHERE id = ?').bind(id).first(), before)
  for (const query of ['flag=bad', 'gameId=missing', 'status=missing', 'cursor=-1', 'cursor=0.5']) assert.equal((await f.request('/api/v1/admin/submissions?' + query, f.moderator)).status, 400)
  assert.equal(((await f.request('/api/v1/admin/submissions?flag=all&gameId=color-lightness', f.moderator)).data.submissions as unknown[]).length, 0)
})

test('tab authorization survives the old cutoff but missing, forged and other-session proofs cannot moderate', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const id = await f.seed(f.owner, 140, '["suspicious"]')
  const input = { id, action: 'mark-clean', reason: 'Reviewed in this tab' }
  for (const proof of ['', f.moderator.csrf, f.owner.reauth, 'x'.repeat(64)]) {
    assert.equal((await f.request('/api/v1/admin/submissions', f.moderator, input, { 'X-Reauthentication-Token': proof })).status, 403)
  }
  assert.equal((await f.db.prepare('SELECT COUNT(*) AS n FROM moderation_actions').first<{ n: number }>())!.n, 0)
  const now = Date.now()
  t.mock.method(Date, 'now', () => now + 2 * 60 * 60 * 1000)
  assert.equal((await f.act(id, 'mark-clean')).status, 200)
  assert.deepEqual(((await f.board()).data.entries as { tags: string[] }[])[0].tags, [])
  const me = (await f.request('/api/v1/me', f.moderator)).data
  assert(!JSON.stringify(me).includes(f.moderator.reauth))
  assert.equal((await f.request('/api/v1/logout', f.moderator, {})).status, 200)
  assert.equal((await f.act(id, 'restore-flags')).status, 401)
})

test('only active verified moderators receive the exact ranked submission ID on per-game boards', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const path = '/api/v1/leaderboards?gameId=speed-unity&difficultyId=normal&scoringVersion=2&period=all-time&limit=10'
  const best = await f.seed(f.owner, 150, '[]', 0, Date.now() - 2 * 86400000)
  const today = await f.seed(f.owner, 140)
  await f.seed(f.owner, 14)
  await f.seed(f.owner, 150, '[]', 0, Date.now() - 86400000) // A later tie cannot change the copied ID.
  await f.seed(f.moderator, 1)
  for (let i = 0; i < 11; i++) await f.seed(await f.player(), 100 - i)
  type Entry = { rank: number; submissionId?: string; player: { id: string } }
  for (const user of [undefined, f.owner]) {
    const reply = await f.request(path + '&moderator=true', user, undefined, { 'X-Moderator': 'true' })
    assert.equal(reply.status, 200)
    assert.equal(JSON.stringify(reply.data).includes('submissionId'), false)
  }
  const read = async (query = path) => (await f.request(query, f.moderator)).data as { entries: Entry[]; ownEntry: Entry | null }
  let board = await read()
  assert.equal(board.entries.length, 10)
  assert.equal(board.entries[0].submissionId, best)
  assert.equal(board.ownEntry?.player.id, f.moderator.id)
  assert.ok(board.ownEntry?.submissionId)
  assert.ok(board.entries.every(row => !!row.submissionId))
  assert.equal((await read(path.replace('period=all-time', 'period=daily'))).entries[0].submissionId, today)
  board = await read(path + '&cursor=10')
  assert.equal(board.entries[0].rank, 11)
  assert.ok(board.entries.every(row => !!row.submissionId))
  assert.equal((await f.act(best, 'delete-score', { confirm: 'delete-score' })).status, 200)
  board = await read()
  assert.notEqual(board.entries[0].submissionId, best)
  const lookup = await f.request('/api/v1/admin/submissions?submissionId=' + board.entries[0].submissionId, f.moderator)
  assert.equal((lookup.data.submissions as { id: string }[])[0].id, board.entries[0].submissionId)
  assert.equal((await f.request('/api/v1/admin/submissions?submissionId=' + today, f.moderator)).status, 200)
  assert.equal(JSON.stringify((await f.request('/api/v1/player-rankings?metric=skill', f.moderator)).data).includes('submissionId'), false)
  await f.db.prepare("UPDATE players SET status = 'suspended' WHERE id = ?").bind(f.moderator.id).run()
  assert.equal(JSON.stringify((await f.request(path, f.moderator)).data).includes('submissionId'), false)
  await f.db.prepare("UPDATE players SET status = 'active' WHERE id = ?").bind(f.moderator.id).run()
  await f.db.prepare('UPDATE sessions SET expires_at = ? WHERE player_id = ?').bind(Date.now() - 1, f.moderator.id).run()
  assert.equal(JSON.stringify((await f.request(path, f.moderator)).data).includes('submissionId'), false)
})

test('exact submission ID lookup finds cleaned runs across filters and keeps confirmed deletion reversible and audited', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const id = await f.seed(f.owner, 140, '["likely-cheated","suspicious"]', 1)
  await f.seed(f.owner, 14)
  const original = await f.db.prepare('SELECT record_json,points,accepted_at,payload_hash,run_flags FROM submissions WHERE id = ?').bind(id).first()
  assert.equal((await f.act(id, 'mark-clean')).status, 200)
  const filtered = '/api/v1/admin/submissions?status=pending-review&flag=any&gameId=color-lightness&cursor=50'
  assert.deepEqual((await f.request(filtered, f.moderator)).data.submissions, [])
  const lookup = `${filtered}&submissionId=${encodeURIComponent(` ${id.toUpperCase()} `)}`
  const found = await f.request(lookup, f.moderator)
  assert.equal(found.status, 200)
  const rows = found.data.submissions as { id: string; flags_cleared: number; review_status: string }[]
  assert.equal(rows.length, 1)
  assert.equal(rows[0].id, id)
  assert.equal(rows[0].flags_cleared, 1)
  assert.equal(found.data.nextCursor, null)
  assert.equal((await f.act(id, 'delete-score')).status, 400)
  assert.equal((await f.act(id, 'delete-score', { confirm: 'delete-score' })).status, 200)
  const deleted = await f.request(lookup, f.moderator)
  assert.equal((deleted.data.submissions as typeof rows)[0].review_status, 'rejected')
  assert.equal(((await f.board()).data.entries as { points: number }[])[0].points, 14)
  assert.deepEqual(await f.db.prepare('SELECT record_json,points,accepted_at,payload_hash,run_flags FROM submissions WHERE id = ?').bind(id).first(), original)
  const audit = await f.db.prepare("SELECT actor_id,reason FROM moderation_actions WHERE submission_id = ? AND action = 'delete-score'").bind(id).first()
  assert.deepEqual({ ...audit }, { actor_id: f.moderator.id, reason: 'Synthetic review' })
  assert.equal((await f.act(id, 'reinstate')).status, 200)
  assert.equal(((await f.board()).data.entries as { points: number }[])[0].points, 140)
})

test('submission ID lookup validates complete IDs, returns no unrelated records and retains moderator authorization', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const id = await f.seed(f.owner, 14)
  for (const value of [id.slice(0, -1), `${id}x`, "' OR 1=1 --", 'not-an-id']) {
    assert.equal((await f.request(`/api/v1/admin/submissions?submissionId=${encodeURIComponent(value)}`, f.moderator)).status, 400)
  }
  const missing = await f.request(`/api/v1/admin/submissions?submissionId=${crypto.randomUUID()}`, f.moderator)
  assert.equal(missing.status, 200)
  assert.deepEqual(missing.data.submissions, [])
  assert.equal(missing.data.nextCursor, null)
  const lookup = `/api/v1/admin/submissions?submissionId=${id}`
  assert.equal((await f.request(lookup)).status, 401)
  assert.equal((await f.request(lookup, f.owner)).status, 403)
  await f.db.prepare("UPDATE players SET status = 'suspended' WHERE id = ?").bind(f.moderator.id).run()
  assert.equal((await f.request(lookup, f.moderator)).status, 403)
})

test('confirmed score removal and repeated/concurrent restoration preserve raw records and exact ranking totals', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const id = await f.seed(f.owner, 140, '["likely-cheated"]')
  await f.seed(f.owner, 14)
  const before = await f.db.prepare('SELECT record_json,points,points_units,accepted_at,payload_hash,impure,run_flags FROM submissions WHERE id = ?').bind(id).first()
  assert.equal((await f.act(id, 'delete-score')).status, 400)
  assert.equal((await f.act(id, 'delete-score', { confirm: 'delete-score', reason: '' })).status, 400)
  assert.equal((await f.act(id, 'delete-score', { confirm: 'delete-score' })).status, 200)
  assert.equal(((await f.board()).data.entries as { points: number }[])[0].points, 14)
  const bestQuery = '/api/v1/library?games=' + encodeURIComponent(JSON.stringify([{ gameId: 'speed-unity', scoringVersion: 2, best: null }]))
  assert.equal(((await f.request(bestQuery, f.owner)).data.bests as { best: { score: number } }[])[0].best.score, 14)
  const restores = await Promise.all([f.act(id, 'reinstate'), f.act(id, 'reinstate')])
  assert(restores.every(reply => reply.status === 200))
  const player = (await f.request('/api/v1/me', f.owner)).data.player as { statistics: { lifetimeGames: string; lifetimePoints: string; skillLevel: string } }
  assert.equal(player.statistics.lifetimeGames, '2')
  assert.equal(player.statistics.lifetimePoints, '154')
  assert.equal(player.statistics.skillLevel, '140')
  assert.deepEqual(await f.db.prepare('SELECT record_json,points,points_units,accepted_at,payload_hash,impure,run_flags FROM submissions WHERE id = ?').bind(id).first(), before)
  const audits = (await f.db.prepare('SELECT actor_id,action,reason FROM moderation_actions WHERE submission_id = ? ORDER BY rowid').bind(id).all<{ actor_id: string; action: string; reason: string }>()).results
  assert.equal(audits.length, 3)
  assert(audits.every(row => row.actor_id === f.moderator.id && row.reason === 'Synthetic review'))
})

test('audit failure rolls score removal back; session revocation or suspension before the batch cannot mutate anything', async t => {
  for (const revoke of ['logout', 'suspend', 'unlink', 'expiry', 'stale-reauth', 'audit-failure']) {
    const f = await fixture()
    t.after(() => f.db.close())
    const id = await f.seed(f.owner, 140, '["likely-cheated"]')
    const batch = f.db.batch.bind(f.db)
    f.db.batch = async statements => {
      if (revoke === 'logout') await f.db.prepare('DELETE FROM sessions WHERE player_id = ?').bind(f.moderator.id).run()
      if (revoke === 'suspend') await f.db.prepare("UPDATE players SET status = 'suspended' WHERE id = ?").bind(f.moderator.id).run()
      if (revoke === 'unlink') await f.db.prepare('DELETE FROM player_identities WHERE player_id = ?').bind(f.moderator.id).run()
      if (revoke === 'expiry') await f.db.prepare('UPDATE sessions SET expires_at = 0 WHERE player_id = ?').bind(f.moderator.id).run()
      if (revoke === 'stale-reauth') await f.db.prepare('UPDATE sessions SET authenticated_at = 0 WHERE player_id = ?').bind(f.moderator.id).run()
      if (revoke === 'audit-failure') f.db.database.exec("CREATE TRIGGER fail_audit BEFORE INSERT ON moderation_actions BEGIN SELECT RAISE(ABORT, 'Synthetic audit failure'); END")
      return batch(statements)
    }
    const reply = await f.act(id, 'delete-score', { confirm: 'delete-score' })
    assert.equal(reply.status, revoke === 'audit-failure' ? 503 : 403)
    assert.equal((await f.db.prepare('SELECT review_status FROM submissions WHERE id = ?').bind(id).first<{ review_status: string }>())!.review_status, 'accepted')
    assert.equal((await f.db.prepare('SELECT COUNT(*) AS n FROM moderation_actions').first<{ n: number }>())!.n, 0)
    assert.equal(((await f.board()).data.entries as { points: number }[])[0].points, 140)
  }
})

test('deleting a moderator removes identifying audit entries while keeping the effective clean tags on another player', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const id = await f.seed(f.owner, 140, '["likely-cheated","suspicious"]')
  assert.equal((await f.act(id, 'mark-clean')).status, 200)
  const response = await createWorker().fetch(new Request(f.env.PUBLIC_ORIGIN + '/api/v1/me', { method: 'DELETE',
    headers: { Origin: f.env.PUBLIC_ORIGIN, 'Content-Type': 'application/json', Cookie: `po_local_session=${f.moderator.token}`, 'X-CSRF-Token': f.moderator.csrf, 'X-Reauthentication-Token': f.moderator.reauth }, body: JSON.stringify({ confirm: 'delete-account' }),
  }), f.env)
  assert.equal(response.status, 200)
  assert.equal((await f.db.prepare('SELECT COUNT(*) AS n FROM moderation_actions WHERE actor_id = ?').bind(f.moderator.id).first<{ n: number }>())!.n, 0)
  assert.deepEqual(((await f.board()).data.entries as { tags: string[] }[])[0].tags, [])
  const state = await f.db.prepare('SELECT actor_id,reason FROM moderation_actions WHERE submission_id = ?').bind(id).first<{ actor_id: string | null; reason: string }>()
  assert.deepEqual({ ...state }, { actor_id: null, reason: 'Tag display state' })
})

test('moderation pages preserve unique records and the active flag/game/status filters', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  for (let i = 0; i < 53; i++) await f.seed(f.owner, 90 + i, '["suspicious"]')
  const query = '/api/v1/admin/submissions?status=accepted&flag=suspicious&gameId=speed-unity'
  const first = await f.request(query, f.moderator)
  assert.equal(first.status, 200)
  assert.equal((first.data.submissions as unknown[]).length, 50)
  assert.equal(first.data.nextCursor, '50')
  const second = await f.request(query + '&cursor=50', f.moderator)
  assert.equal((second.data.submissions as unknown[]).length, 3)
  assert.equal(second.data.nextCursor, null)
  const ids = [...first.data.submissions as { id: string }[], ...second.data.submissions as { id: string }[]].map(row => row.id)
  assert.equal(new Set(ids).size, 53)
  assert.equal(((await f.request(query.replace('suspicious', 'likely-cheated'), f.moderator)).data.submissions as unknown[]).length, 0)
})
