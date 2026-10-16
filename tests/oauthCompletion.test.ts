import assert from 'node:assert/strict'
import test from 'node:test'
import { tabAuthenticationProof } from '../worker/tabAuthentication.ts'
import { LocalDatabase } from '../tooling/sqlite.ts'
import { applyMigrations } from '../tooling/migrations.ts'
import { createWorker } from '../worker/index.ts'
import { hash, randomToken } from '../worker/security.ts'
import type { Env, Statement } from '../worker/platform.ts'

async function fixture() {
  const db = new LocalDatabase()
  applyMigrations(db.database)
  const env: Env = { DB: db, PUBLIC_ORIGIN: 'http://localhost:8787', LOCAL_DEVELOPMENT: 'true', SUBMISSIONS_ENABLED: 'false' }
  const id = crypto.randomUUID()
  const token = randomToken()
  const csrf = randomToken()
  const tokenHash = await hash(token)
  const now = Date.now()
  await db.prepare('INSERT INTO players(id, display_name, created_at, updated_at) VALUES (?, ?, ?, ?)').bind(id, 'Original', now, now).run()
  await db.prepare('INSERT INTO player_identities(id, player_id, provider_key, provider_subject, linked_at) VALUES (?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), id, 'discord', 'synthetic', now).run()
  await db.prepare('INSERT INTO sessions(token_hash, player_id, csrf_token, created_at, last_active_at, expires_at, authenticated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(tokenHash, id, csrf, now, now, now + 604800000, now).run()
  const waiting: (() => void)[] = []
  const app = createWorker({ discord: {
    authorizationUrl: (state, callback) => `${callback}?state=${state}&code=synthetic`,
    identify: async () => {
      await new Promise<void>(resolve => waiting.push(resolve))
      return { subject: 'synthetic', displayName: 'Updated', username: 'synthetic_name', avatarUrl: null }
    },
  } })
  const headers = { Origin: env.PUBLIC_ORIGIN, Cookie: `po_local_session=${token}`, 'Content-Type': 'application/json', 'X-CSRF-Token': csrf, 'X-Reauthentication-Token': await tabAuthenticationProof(tokenHash, now) }
  const request = (path: string, method = 'POST', body: unknown = {}) => app.fetch(new Request(`${env.PUBLIC_ORIGIN}${path}`, { method, headers, body: JSON.stringify(body) }), env)
  async function begin() {
    const start = await request('/auth/discord/start', 'POST', { purpose: 'reauth' })
    assert.equal(start.status, 200)
    const { url } = await start.json() as { url: string }
    const response = app.fetch(new Request(url, { headers: { Cookie: `${headers.Cookie}; ${start.headers.get('Set-Cookie')!.split(';')[0]}` } }), env)
    return { response }
  }
  async function pending(count = 1) {
    for (let i = 0; i < 100 && waiting.length < count; i++) await new Promise(resolve => setTimeout(resolve, 0))
    assert.equal(waiting.length, count)
  }
  return { db, id, tokenHash, env, request, begin, pending, release: () => waiting.splice(0).forEach(resolve => resolve()) }
}

for (const reason of ['logout', 'revocation', 'expiry', 'idle expiry', 'deletion'] as const) {
  test(`delayed reauthentication cannot complete after ${reason}`, async t => {
    const f = await fixture()
    t.after(() => f.db.close())
    const callback = await f.begin()
    await f.pending()
    if (reason === 'logout') assert.equal((await f.request('/api/v1/logout')).status, 200)
    else if (reason === 'deletion') assert.equal((await f.request('/api/v1/me', 'DELETE', { confirm: 'delete-account' })).status, 200)
    else if (reason === 'revocation') await f.db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(f.tokenHash).run()
    else if (reason === 'expiry') await f.db.prepare('UPDATE sessions SET expires_at = 0 WHERE token_hash = ?').bind(f.tokenHash).run()
    else await f.db.prepare('UPDATE sessions SET last_active_at = ? WHERE token_hash = ?').bind(Date.now() - 86400000, f.tokenHash).run()
    f.release()
    const response = await callback.response
    assert.equal(response.status, 403)
    assert.equal(response.headers.get('Set-Cookie'), null)
    assert.equal(await f.db.prepare('SELECT COUNT(*) n FROM sessions WHERE token_hash != ?').bind(f.tokenHash).first('n'), 0)
    if (reason === 'deletion') {
      assert.equal(await f.db.prepare('SELECT COUNT(*) n FROM players').first('n'), 0)
      assert.equal(await f.db.prepare('SELECT COUNT(*) n FROM deletion_receipts').first('n'), 1)
    } else assert.equal(await f.db.prepare('SELECT display_name FROM players WHERE id = ?').bind(f.id).first('display_name'), 'Original')
  })
}

test('reauthentication checks expiry at completion rather than callback arrival', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  await f.db.prepare('UPDATE sessions SET expires_at = ?').bind(now + 1000).run()
  const callback = await f.begin()
  await f.pending()
  now += 1000
  f.release()
  assert.equal((await callback.response).status, 403)
  assert.equal(await f.db.prepare('SELECT COUNT(*) n FROM sessions').first('n'), 1)
})

test('revocation immediately before the completion batch prevents session and profile writes', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const callback = await f.begin()
  await f.pending()
  const batch = f.db.batch.bind(f.db)
  t.mock.method(f.db, 'batch', async (statements: Statement[]) => {
    await f.db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(f.tokenHash).run()
    return batch(statements)
  })
  f.release()
  assert.equal((await callback.response).status, 403)
  assert.equal(await f.db.prepare('SELECT COUNT(*) n FROM sessions').first('n'), 0)
  assert.equal(await f.db.prepare('SELECT display_name FROM players').first('display_name'), 'Original')
})

test('competing delayed callbacks rotate an originating session at most once', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const first = await f.begin()
  await f.pending()
  const second = await f.begin()
  await f.pending(2)
  f.release()
  const responses = await Promise.all([first.response, second.response])
  assert.deepEqual(responses.map(response => response.status).sort(), [303, 403])
  assert.equal(await f.db.prepare('SELECT COUNT(*) n FROM sessions').first('n'), 1)
  assert.equal(await f.db.prepare('SELECT COUNT(*) n FROM sessions WHERE token_hash = ?').bind(f.tokenHash).first('n'), 0)
})

test('an identity removed before the completion batch cannot authorize reauthentication', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const callback = await f.begin()
  await f.pending()
  const batch = f.db.batch.bind(f.db)
  t.mock.method(f.db, 'batch', async (statements: Statement[]) => {
    await f.db.prepare('DELETE FROM player_identities WHERE player_id = ?').bind(f.id).run()
    return batch(statements)
  })
  f.release()
  assert.equal((await callback.response).status, 403)
  assert.equal(await f.db.prepare('SELECT COUNT(*) n FROM sessions').first('n'), 1)
  assert.equal(await f.db.prepare('SELECT display_name FROM players').first('display_name'), 'Original')
})

test('a failed completion batch rolls back replacement session, cache and originating-session removal', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  f.db.database.exec("CREATE TRIGGER reject_cache BEFORE UPDATE OF display_name ON players BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END")
  const callback = await f.begin()
  await f.pending()
  f.release()
  const response = await callback.response
  assert.equal(response.status, 503)
  assert.equal(response.headers.get('Set-Cookie'), null)
  assert.equal(await f.db.prepare('SELECT COUNT(*) n FROM sessions').first('n'), 1)
  assert.equal(await f.db.prepare('SELECT token_hash FROM sessions').first('token_hash'), f.tokenHash)
  assert.equal(await f.db.prepare('SELECT display_name FROM players').first('display_name'), 'Original')
})

test('suspended accounts can reauthenticate and delete their account with the rotated session', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  await f.db.prepare("UPDATE players SET status = 'suspended'").run()
  const callback = await f.begin()
  await f.pending()
  f.release()
  const response = await callback.response
  assert.equal(response.status, 303)
  const row = await f.db.prepare('SELECT csrf_token FROM sessions').first<{ csrf_token: string }>()
  const deleted = await createWorker().fetch(new Request(`${f.env.PUBLIC_ORIGIN}/api/v1/me`, {
    method: 'DELETE', headers: { Origin: f.env.PUBLIC_ORIGIN, 'Content-Type': 'application/json', 'X-CSRF-Token': row!.csrf_token, 'X-Reauthentication-Token': new URLSearchParams(new URL(response.headers.get('Location')!).hash.split('?')[1]).get('reauth')!,
      Cookie: response.headers.getSetCookie().find(cookie => cookie.startsWith('po_local_session='))!.split(';')[0] },
    body: JSON.stringify({ confirm: 'delete-account' }),
  }), f.env)
  assert.equal(deleted.status, 200)
  assert.equal(await f.db.prepare('SELECT COUNT(*) n FROM players').first('n'), 0)
})
