import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { LocalDatabase } from '../tooling/sqlite.ts'
import { applyMigrations } from '../tooling/migrations.ts'
import { announcementConfiguration, announcementStatements, checkAnnouncementWebhook, deliverAnnouncements, dispatchAnnouncements, verificationStatement } from '../worker/recordAnnouncements.ts'
import { createWorker } from '../worker/index.ts'
import { hash, randomToken } from '../worker/security.ts'
import { evidenceFixture } from '../tooling/evidenceFixture.ts'
import { minimumRunDuration } from '../worker/runDuration.ts'
import type { Env } from '../worker/platform.ts'
import type { RunRecord } from '../src/types/records.ts'

async function fixture() {
  const db = new LocalDatabase()
  applyMigrations(db.database)
  const env: Env = { DB: db, APP_ENV: 'local', PUBLIC_ORIGIN: 'http://localhost:8787', LOCAL_DEVELOPMENT: 'true', SUBMISSIONS_ENABLED: 'true',
    RECORD_ANNOUNCEMENTS_ENABLED: 'true', DISCORD_RECORD_WEBHOOK_ID: '111111111111111111',
    DISCORD_RECORD_WEBHOOK_URL: 'https://discord.com/api/webhooks/111111111111111111/synthetic-test-token' }
  for (const player of ['a', 'b', 'c']) await db.prepare('INSERT INTO players(id, display_name, created_at, updated_at) VALUES (?, ?, 1, 1)').bind(player, 'Private OAuth name').run()
  let time = 100
  function insert(id: string, score: number, options: { player?: string; status?: string; version?: number; difficulty?: string; verified?: boolean; flags?: string; impure?: number; behavior?: string; hold?: number; moderation?: string } = {}) {
    return db.prepare(`INSERT INTO submissions(id, ticket_id, player_id, client_run_id, game_id, difficulty_id, scoring_version, points, accepted_at,
      record_json, payload_hash, impure, review_status, run_flags, behavior_flags, investigation_hold, moderation_flag, announcement_verified)
      VALUES (?, ?, ?, ?, 'speed-unity', ?, ?, ?, ?, '{}', 'hash', ?, ?, ?, ?, ?, ?, ?)`)
      .bind(id, 'ticket-' + id, options.player ?? 'a', 'run-' + id, options.difficulty ?? 'normal', options.version ?? 2, score, time++, options.impure ?? 0,
        options.status ?? 'accepted', options.flags ?? '[]', options.behavior ?? '[]', options.hold ?? 0, options.moderation ?? null, options.verified === false ? 0 : 1)
  }
  const run = (id: string, score: number, options?: Parameters<typeof insert>[2]) => db.batch([insert(id, score, options), ...announcementStatements(env, id, time)])
  const events = () => db.database.prepare('SELECT * FROM discord_record_events ORDER BY sequence').all()
  const deliver = (send: typeof fetch, now = 1000) => deliverAnnouncements(env, send, () => now)
  return { db, env, run, insert, events, deliver }
}

test('strict numerical all-time improvements include self records, exclude empty boards and ties regardless of tie ordering', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  await f.run('first', 10)
  await f.run('tie-earlier-id', 10, { player: 'b' })
  await f.db.prepare("UPDATE submissions SET accepted_at = 1 WHERE id = 'tie-earlier-id'").run()
  await f.run('own-improvement', 12)
  await f.run('other-improvement', 12.1, { player: 'b' })
  await f.run('own-tie', 12.1, { player: 'b' })
  await f.run('own-lower', 11, { player: 'b' })
  assert.deepEqual(f.events().map(e => [e.submission_id, e.new_score, e.previous_score]), [['own-improvement', 12, 10], ['other-improvement', 12.1, 12]])
  assert.equal(new Set(f.events().map(e => e.id)).size, 2)
  await f.db.batch(announcementStatements(f.env, 'other-improvement', 200))
  await f.db.prepare("UPDATE submissions SET review_status = 'hidden' WHERE id = 'own-improvement'").run()
  await f.db.batch([f.db.prepare("UPDATE submissions SET review_status = 'accepted' WHERE id = 'own-improvement'"), ...announcementStatements(f.env, 'own-improvement', 300)])
  assert.equal(f.events().length, 2)
})

test('isolate difficulty/current scoring partitions and use the public maximum even when it is flagged', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  await f.run('legacy-first', 100, { version: 1 })
  await f.run('legacy-next', 110, { version: 1 })
  await f.run('normal-first', 5)
  await f.run('hard-first', 20, { difficulty: 'hard' })
  await f.run('hard-next', 22, { difficulty: 'hard' })
  await f.run('flagged-top', 50, { flags: '["suspicious"]' })
  await f.run('below-public-top', 49, { player: 'b' })
  await f.run('above-public-top', 51, { player: 'b' })
  assert.deepEqual(f.events().map(e => [e.submission_id, e.previous_score]), [['hard-next', 20], ['above-public-top', 50]])
  await f.db.prepare("UPDATE profile_scoring SET scoring_version = 1 WHERE game_id = 'speed-unity'").run()
  await f.run('catalog-mismatch', 52)
  assert.equal(f.events().length, 2)
})

test('ineligible, provisional, flagged and unverified new scores never announce', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  await f.run('first', 1)
  const cases: Parameters<typeof f.insert>[2][] = [
    { status: 'pending-review' }, { status: 'hidden' }, { status: 'rejected' }, { verified: false },
    { flags: '["suspicious"]' }, { behavior: '["suspicious"]' }, { flags: '["likely-cheated"]' }, { impure: 1 }, { hold: 1 }, { moderation: 'uncapped-150' },
  ]
  for (const [i, options] of cases.entries()) await f.run('ineligible-' + i, i + 2, options)
  await f.db.prepare("UPDATE players SET status = 'suspended' WHERE id = 'b'").run()
  await f.run('suspended', 100, { player: 'b' })
  assert.equal(f.events().length, 0)
  await f.db.batch([f.db.prepare("UPDATE submissions SET review_status = 'accepted' WHERE id = 'ineligible-0'"), ...announcementStatements(f.env, 'ineligible-0', 400)])
  assert.equal(f.events().length, 0, 'Late approval below the current all-time high is not a world record')
})

test('first clean acceptance after review announces once; rejections/restorations cannot replay it', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  await f.run('first', 1)
  await f.run('reviewed', 2, { status: 'pending-review' })
  assert.equal(f.events().length, 0)
  await f.db.batch([f.db.prepare("UPDATE submissions SET review_status = 'accepted' WHERE id = 'reviewed'"), ...announcementStatements(f.env, 'reviewed', 200)])
  assert.equal(f.events().length, 1)
  await f.db.prepare("UPDATE submissions SET review_status = 'rejected' WHERE id = 'reviewed'").run()
  await f.db.batch([f.db.prepare("UPDATE submissions SET review_status = 'accepted' WHERE id = 'reviewed'"), ...announcementStatements(f.env, 'reviewed', 300)])
  assert.equal(f.events().length, 1)
})

test('serialized concurrent submissions snapshot actual prior highs; ties and duplicate processing do not duplicate events', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  await f.run('first', 1)
  await Promise.all([f.run('concurrent-a', 3), f.run('concurrent-tie', 3, { player: 'b' }), f.run('concurrent-higher', 5, { player: 'c' })])
  assert.deepEqual(f.events().map(e => [e.new_score, e.previous_score]), [[3, 1], [5, 3]])
  await Promise.all(Array.from({ length: 4 }, () => f.db.batch(announcementStatements(f.env, 'concurrent-a', 500))))
  assert.equal(f.events().length, 2)
  await assert.rejects(f.db.batch([f.insert('rolled-back', 10), ...announcementStatements(f.env, 'rolled-back', 600), f.db.prepare('INSERT INTO missing_table VALUES (1)')]))
  assert.equal(f.events().length, 2)
  assert.equal(f.db.database.prepare("SELECT id FROM submissions WHERE id = 'rolled-back'").get(), undefined)
})

test('behavioral history writes in the same batch suppress events and event writes honor moderator guards', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  await f.run('first', 1)
  await f.db.batch([f.insert('flagged-in-batch', 2), f.db.prepare("UPDATE submissions SET behavior_flags = '[\"suspicious\"]' WHERE id = 'flagged-in-batch'"), ...announcementStatements(f.env, 'flagged-in-batch', 200)])
  await f.db.batch([f.insert('denied', 3, { status: 'pending-review' }), ...announcementStatements(f.env, 'denied', 300, { sql: '0', bindings: [] })])
  assert.equal(f.events().length, 0)
  assert.equal(f.db.database.prepare("SELECT announcement_checked FROM submissions WHERE id = 'denied'").get()!.announcement_checked, 0)
})

test('concurrent delivery claims once, sends a complete embed and durably deduplicates', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  await f.run('first', 10)
  await f.run('next', 12)
  await f.db.prepare("UPDATE players SET avatar_url = 'https://cdn.discordapp.com/avatars/synthetic/avatar.png' WHERE id = 'a'").run()
  const payloads: { embeds: { title: string; thumbnail?: { url: string }; fields: { name: string; value: string }[]; url: string; footer: { text: string } }[]; allowed_mentions: { parse: string[] } }[] = []
  const send: typeof fetch = async (url, init) => {
    assert.equal(new URL(String(url)).searchParams.get('wait'), 'true')
    payloads.push(JSON.parse(String(init?.body)))
    return Response.json({ id: '123456789' })
  }
  await Promise.all(Array.from({ length: 6 }, () => f.deliver(send)))
  await f.deliver(send)
  assert.equal(payloads.length, 1)
  assert.deepEqual(payloads[0].allowed_mentions.parse, [])
  const fields = Object.fromEntries(payloads[0].embeds[0].fields.map(field => [field.name, field.value]))
  assert.equal(payloads[0].embeds[0].title, 'New World Record! (˶✪⁭ᗜ✪˶)´ˎ-')
  assert.equal(payloads[0].embeds[0].thumbnail?.url, 'https://cdn.discordapp.com/avatars/synthetic/avatar.png')
  assert.equal(fields['Game/Difficulty.'], 'Unity · Normal')
  assert.equal(fields.Player, 'Player 1 [#1]')
  assert.equal(Number(fields['New score']), 12)
  assert.equal(Number(fields['Previous highest score']), 10)
  assert.equal(Number(fields.Improvement), 2)
  assert.equal(fields['Public profile'], 'http://localhost:8787/#profile/user/1')
  assert(payloads[0].embeds[0].url.includes('#leaderboards?gameId=speed-unity&difficultyId=normal&scoringVersion=2&period=all-time'))
  assert.equal(payloads[0].embeds[0].footer.text, 'All-time · Scoring v2')
  assert(!JSON.stringify(payloads[0]).includes(String(f.events()[0].id)))
  assert.equal(f.events()[0].state, 'sent')
  assert.equal(f.events()[0].message_id, '123456789')
})

test('failed Discord deliveries retry explicit 429 rejection with persisted cooldown and bounded attempts', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  await f.run('first', 1)
  await f.run('next', 2)
  let calls = 0
  const limited: typeof fetch = async () => { calls++; return Response.json({ retry_after: 2 }, { status: 429, headers: { 'Retry-After': '3' } }) }
  await f.deliver(limited, 1000)
  assert.equal(f.events()[0].state, 'pending')
  assert.equal(f.events()[0].next_attempt_at, 5000)
  await f.deliver(limited, 4999)
  assert.equal(calls, 1)
  await f.deliver(async () => { calls++; return Response.json({ id: '123' }) }, 5000)
  assert.equal(calls, 2)
  assert.equal(f.events()[0].state, 'sent')
  await f.run('another', 3)
  await f.db.prepare("UPDATE discord_record_events SET attempts = 7 WHERE state = 'pending'").run()
  await f.deliver(limited, 6000)
  assert.equal(f.events()[1].state, 'failed')
  assert.equal(f.events()[1].last_error, 'retry-limit')
})

test('timeouts, server errors and interrupted sends remain uncertain; permanent rejection is retained without replay', async t => {
  for (const failure of ['timeout', 'network', 'server', 'invalid-success', 'crash', 'permanent']) {
    const f = await fixture()
    t.after(() => f.db.close())
    await f.run('first', 1)
    await f.run('next', 2)
    let calls = 0
    const send: typeof fetch = async (_url, init) => {
      calls++
      if (failure === 'network') throw new Error('Do not persist this secret URL')
      if (failure === 'server') return new Response('', { status: 503 })
      if (failure === 'permanent') return new Response('', { status: 404 })
      if (failure === 'invalid-success') return Response.json({})
      return new Promise((_resolve, reject) => init!.signal!.addEventListener('abort', () => reject(new Error('timeout')), { once: true }))
    }
    if (failure === 'crash') await f.db.prepare("UPDATE discord_record_events SET state = 'sending', claim_expires_at = 999").run()
    await deliverAnnouncements(f.env, send, () => 1000, 5)
    await f.deliver(send, 100000)
    assert.equal(calls, failure === 'crash' ? 0 : 1)
    assert.equal(f.events()[0].state, failure === 'permanent' ? 'failed' : 'uncertain')
    assert(!String(f.events()[0].last_error).includes('secret'))
  }
})

test('malformed rate-limit bodies still retry safely, and delivery follows commit sequence rather than acceptance timestamps', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  await f.run('first', 1)
  await f.run('next', 2)
  await f.run('third', 3)
  await f.db.prepare("UPDATE discord_record_events SET created_at = 1 WHERE submission_id = 'third'").run()
  await f.deliver(async () => new Response('not-json', { status: 429, headers: { 'Retry-After': '2' } }))
  assert.equal(f.events()[0].state, 'pending')
  assert.equal(f.events()[0].next_attempt_at, 4000)
  const scores: number[] = []
  await f.deliver(async (_url, init) => {
    const payload = JSON.parse(String(init?.body))
    scores.push(Number(payload.embeds[0].fields.find((field: { name: string }) => field.name === 'New score').value))
    return Response.json({ id: '123' })
  }, 4000)
  assert.deepEqual(scores, [2, 3])
})

test('rate-limit success headers pause later sends and cancelled eligibility prevents delivery', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  await f.run('first', 1)
  await f.run('next', 2)
  await f.run('third', 3)
  let calls = 0
  const send: typeof fetch = async () => { calls++; return Response.json({ id: '123' }, { headers: { 'X-RateLimit-Remaining': '0', 'X-RateLimit-Reset-After': '2' } }) }
  await f.deliver(send)
  assert.equal(calls, 1)
  await f.deliver(send, 3999)
  assert.equal(calls, 1)
  await f.db.prepare("UPDATE submissions SET behavior_flags = '[\"suspicious\"]' WHERE id = 'third'").run()
  await f.deliver(send, 4000)
  assert.equal(calls, 1)
  assert.equal(f.events()[1].state, 'cancelled')
})

test('environment/secret pins, preview and disabled deployments fail closed; suppression masks public identity', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  await f.run('first', 1)
  await f.run('next', 2)
  let calls = 0
  const send: typeof fetch = async () => { calls++; return Response.json({ id: '123' }) }
  for (const override of [
    { RECORD_ANNOUNCEMENTS_ENABLED: 'false' }, { DISCORD_RECORD_WEBHOOK_URL: '' }, { DISCORD_RECORD_WEBHOOK_ID: '222222222222222222' },
    { APP_ENV: 'preview' as const }, { APP_ENV: 'production' as const }, { PUBLIC_ORIGIN: 'https://example.com' },
    { DISCORD_RECORD_WEBHOOK_URL: 'https://example.com/api/webhooks/111111111111111111/token' },
  ]) await deliverAnnouncements({ ...f.env, ...override }, send, () => 1000)
  assert.equal(calls, 0)
  await f.db.prepare("UPDATE players SET profile_suppressed = 1 WHERE id = 'a'").run()
  await f.deliver(async (_url, init) => {
    const payload = JSON.parse(String(init?.body))
    assert.equal(payload.embeds[0].fields.find((field: { name: string }) => field.name === 'Player').value, 'Player [#1]')
    assert(!String(init?.body).includes('#profile/'))
    assert.equal(payload.embeds[0].thumbnail, undefined)
    return Response.json({ id: '123' })
  })
  await f.db.prepare("DELETE FROM players WHERE id = 'a'").run()
  assert.equal(f.events().length, 0)
  assert.deepEqual(f.db.database.prepare('PRAGMA foreign_key_check').all(), [])
})

test('production embeds use production links and the current global Skill rank at delivery', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  Object.assign(f.env, { APP_ENV: 'production', PUBLIC_ORIGIN: 'https://olympics.piemanray314.com', LOCAL_DEVELOPMENT: 'false',
    DISCORD_RECORD_WEBHOOK_ID: '222222222222222222', DISCORD_RECORD_WEBHOOK_URL: 'https://canary.discord.com/api/webhooks/222222222222222222/synthetic-production-token' })
  await f.db.prepare("UPDATE player_profiles SET username = 'piemanray314' WHERE player_id = 'a'").run()
  await f.run('first', 10)
  await f.run('next', 12)
  // A later eligible run in another partition changes global Skill, not this record.
  await f.run('other-hard-first', 100, { player: 'b', difficulty: 'hard' })
  assert.equal(f.events().length, 1)
  await f.deliver(async (url, init) => {
    assert.equal(new URL(String(url)).hostname, 'discord.com')
    assert(new URL(String(url)).pathname.includes('/222222222222222222/'))
    const payload = JSON.parse(String(init?.body))
    const embed = payload.embeds[0]
    const fields = Object.fromEntries(embed.fields.map((field: { name: string; value: string }) => [field.name, field.value]))
    assert.equal(fields.Player, 'piemanray314 [#2]')
    assert.equal(fields['Public profile'], 'https://olympics.piemanray314.com/#profile/user/1')
    assert(embed.url.startsWith('https://olympics.piemanray314.com/#leaderboards?'))
    assert(!String(init?.body).includes('staging') && !String(init?.body).includes(String(f.events()[0].id)))
    assert.equal(embed.thumbnail, undefined, 'Players without an avatar do not get a broken thumbnail')
    return Response.json({ id: '123' })
  })
  assert.equal(f.events()[0].state, 'sent')
})

test('waitUntil registers delivery without awaiting the Discord response', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const promises: Promise<unknown>[] = []
  // No pending events means this never reaches the network.
  dispatchAnnouncements(f.env, { waitUntil: promise => { promises.push(promise) } })
  assert.equal(promises.length, 1)
  await Promise.all(promises)
})

test('configuration diagnostics explain rejection without revealing webhook tokens or URLs', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  assert.equal(announcementConfiguration(f.env).issue, null)
  const wrongPin = announcementConfiguration({ ...f.env, DISCORD_RECORD_WEBHOOK_ID: '222222222222222222' })
  assert.equal(wrongPin.issue, 'webhook-id-mismatch')
  assert.equal(wrongPin.webhookId, '111111111111111111')
  for (const [change, reason] of [
    [{ DISCORD_RECORD_WEBHOOK_URL: '' }, 'missing-webhook-url'],
    [{ DISCORD_RECORD_WEBHOOK_ID: '' }, 'missing-webhook-id'],
    [{ DISCORD_RECORD_WEBHOOK_URL: 'invalid-secret-value' }, 'invalid-webhook-url'],
    [{ DISCORD_RECORD_WEBHOOK_URL: f.env.DISCORD_RECORD_WEBHOOK_URL + '?wait=true' }, 'webhook-query-not-supported'],
    [{ DISCORD_RECORD_WEBHOOK_URL: f.env.DISCORD_RECORD_WEBHOOK_URL!.replace('discord.com', 'example.com') }, 'unsupported-webhook-host'],
    [{ DISCORD_RECORD_WEBHOOK_URL: f.env.DISCORD_RECORD_WEBHOOK_URL + '#fragment' }, 'webhook-fragment-not-supported'],
  ] as const) assert.equal(announcementConfiguration({ ...f.env, ...change }).issue, reason)
  const serialized = JSON.stringify([announcementConfiguration(f.env), wrongPin])
  assert(!serialized.includes('synthetic-test-token') && !serialized.includes('https:'))
  const response = await createWorker().fetch(new Request(f.env.PUBLIC_ORIGIN + '/api/v1/admin/record-announcements'), f.env)
  assert.equal(response.status, 401, 'Configuration diagnostics require the existing moderator authorization')
  for (const [player, subject, expected] of [['b', 'ordinary-test-user', 403], ['a', 'local-moderator-fixture', 200]] as const) {
    const token = randomToken()
    const now = Date.now()
    await f.db.prepare("INSERT INTO player_identities(id,player_id,provider_key,provider_subject,linked_at) VALUES (?,?,'discord',?,?)")
      .bind(crypto.randomUUID(), player, subject, now).run()
    await f.db.prepare('INSERT INTO sessions(token_hash,player_id,csrf_token,created_at,last_active_at,expires_at,authenticated_at) VALUES (?,?,?,?,?,?,?)')
      .bind(await hash(token), player, 'csrf', now, now, now + 86400000, now).run()
    const result = await createWorker().fetch(new Request(f.env.PUBLIC_ORIGIN + '/api/v1/admin/record-announcements', { headers: { Cookie: `po_local_session=${token}` } }), f.env)
    assert.equal(result.status, expected)
    if (expected === 200) assert.deepEqual(await result.json(), announcementConfiguration(f.env))
  }
})

test('Canary webhooks use the stable pinned Discord endpoint and GET probes never expose credentials', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  f.env.DISCORD_RECORD_WEBHOOK_URL = f.env.DISCORD_RECORD_WEBHOOK_URL!.replace('discord.com', 'canary.discord.com')
  assert.equal(announcementConfiguration(f.env).issue, null)
  const checked = await checkAnnouncementWebhook(f.env, async (input, init) => {
    const url = new URL(String(input))
    assert.equal(url.hostname, 'discord.com')
    assert.equal(url.search, '')
    assert.equal(init!.method, 'GET')
    assert.equal(init!.redirect, 'manual')
    return Response.json({ id: '111111111111111111', type: 1, token: 'must-stay-secret', name: 'private-channel' })
  })
  assert.deepEqual(checked, { httpStatus: 200, incomingWebhook: true, idMatches: true })
  assert(!JSON.stringify(checked).includes('must-stay-secret') && !JSON.stringify(checked).includes('private-channel'))
  await f.run('first', 1)
  await f.run('next', 2)
  await f.deliver(async (input, init) => {
    assert.equal(new URL(String(input)).hostname, 'discord.com')
    assert.equal(init!.method, 'POST')
    assert.equal(init!.redirect, 'manual')
    return Response.json({ id: '123' })
  })
  assert.equal(f.events()[0].state, 'sent')
  for (const hostname of ['canary.discord.com.example.com', 'example.canary.discord.com', 'example.com']) {
    assert.equal(announcementConfiguration({ ...f.env, DISCORD_RECORD_WEBHOOK_URL: f.env.DISCORD_RECORD_WEBHOOK_URL!.replace('canary.discord.com', hostname) }).issue, 'unsupported-webhook-host')
  }
  assert.deepEqual(await checkAnnouncementWebhook(f.env, async () => new Response('', { status: 404 })), { httpStatus: 404, incomingWebhook: false, idMatches: false })
  assert.deepEqual(await checkAnnouncementWebhook(f.env, async () => { throw new Error('secret must not escape') }), { httpStatus: null, incomingWebhook: false, idMatches: false })
})

test('redirect responses never follow or forward a webhook credential and are retained for inspection', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  await f.run('first', 1)
  await f.run('next', 2)
  let calls = 0
  const redirect: typeof fetch = async (_input, init) => {
    calls++
    assert.equal(init!.redirect, 'manual')
    return new Response('', { status: 307, headers: { Location: 'https://example.com/must-not-follow' } })
  }
  await f.deliver(redirect)
  await f.deliver(redirect, 100000)
  assert.equal(calls, 1)
  assert.equal(f.events()[0].state, 'failed')
  assert.equal(f.events()[0].last_error, 'discord-redirect')
  assert(!String(f.events()[0].last_error).includes('example.com'))
})

test('migration preserves scores, projections and statistics; disabled code works before migration', async t => {
  const db = new LocalDatabase()
  t.after(() => db.close())
  const directory = new URL('../migrations/', import.meta.url)
  for (const name of readdirSync(directory).filter(name => /^\d{4}_.*\.sql$/.test(name) && name < '0016').sort()) db.database.exec(readFileSync(new URL(name, directory), 'utf8'))
  db.database.exec(`INSERT INTO players(id, display_name, created_at, updated_at) VALUES ('a', 'Synthetic', 1, 1);
    INSERT INTO submissions(id, ticket_id, player_id, client_run_id, game_id, difficulty_id, scoring_version, points, accepted_at, record_json, payload_hash, impure, review_status)
    VALUES ('old', 'old-ticket', 'a', 'old-run', 'speed-unity', 'normal', 2, 10, 1, '{}', 'hash', 0, 'accepted');`)
  const scores = db.database.prepare('SELECT * FROM submissions').all()
  const bests = db.database.prepare('SELECT * FROM player_bests').all()
  const stats = db.database.prepare('SELECT * FROM player_statistics').all()
  const env: Env = { DB: db, APP_ENV: 'local', PUBLIC_ORIGIN: 'http://localhost:8787' }
  assert.deepEqual(announcementStatements(env, 'old', 1), [])
  assert.deepEqual(verificationStatement(env, 'old', true), [])
  await deliverAnnouncements(env)
  db.database.exec(readFileSync(new URL('0016_discord_records.sql', directory), 'utf8'))
  assert.deepEqual(db.database.prepare('SELECT * FROM submissions').all().map(row => {
    const { announcement_verified, announcement_checked, ...original } = row
    assert.equal(announcement_verified, 0)
    assert.equal(announcement_checked, 0)
    return original
  }), scores.map(row => ({ ...row })))
  assert.deepEqual(db.database.prepare('SELECT * FROM player_bests').all(), bests)
  assert.deepEqual(db.database.prepare('SELECT * FROM player_statistics').all(), stats)
  assert.equal(db.database.prepare('SELECT COUNT(*) count FROM discord_record_events').get()!.count, 0)
})

test('real submission API verifies server evidence, persists event once and returns without Discord', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  const now = Date.now()
  const token = randomToken()
  await f.db.prepare('INSERT INTO sessions(token_hash, player_id, csrf_token, created_at, last_active_at, expires_at, authenticated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(await hash(token), 'a', 'csrf', now, now, now + 86400000, now).run()
  const app = createWorker()
  async function submit(record: RunRecord, ticketId: string) {
    await f.db.prepare(`INSERT INTO run_tickets(id, player_id, session_hash, game_id, difficulty_id, scoring_version, issued_at, expires_at, authorization_version, anti_cheat_version, claimed_at)
      VALUES (?, 'a', ?, ?, ?, ?, ?, ?, 1, 1, ?)`)
      .bind(ticketId, await hash(token), record.gameId, record.difficultyId, record.scoringVersion, now - minimumRunDuration(record) - 100, now + 86400000, now - minimumRunDuration(record)).run()
    const request = () => new Request('http://localhost:8787/api/v1/submissions', { method: 'POST', headers: { Origin: 'http://localhost:8787', Cookie: `po_local_session=${token}`, 'X-CSRF-Token': 'csrf', 'Content-Type': 'application/json' }, body: JSON.stringify({ ticketId, record }) })
    return { request, response: await app.fetch(request(), f.env) }
  }
  // Clean synthetic Spam fixture scores 2.5. Seed a lower accepted baseline.
  const { record } = await evidenceFixture('speed/spam')
  await f.db.prepare(`INSERT INTO submissions(id, ticket_id, player_id, client_run_id, game_id, difficulty_id, scoring_version, points, accepted_at, record_json, payload_hash, impure, review_status)
    VALUES ('baseline', 'baseline-ticket', 'b', 'baseline-run', ?, ?, ?, 1, ?, '{}', 'hash', 0, 'accepted')`).bind(record.gameId, record.difficultyId, record.scoringVersion, now - 1).run()
  const submitted = await submit(record, 'verified-ticket')
  assert.equal(submitted.response.status, 201, await submitted.response.clone().text())
  const retries = await Promise.all(Array.from({ length: 4 }, () => app.fetch(submitted.request(), f.env)))
  assert(retries.every(response => response.status === 200))
  assert.equal(f.events().length, 1)
  assert.equal(f.events()[0].state, 'pending')
  assert.equal(f.events()[0].previous_score, 1)
  const invalid = await submit({ ...record, runId: crypto.randomUUID(), telemetry: {} }, 'invalid-evidence-ticket')
  assert.equal(invalid.response.status, 400)
  assert.equal(f.events().length, 1)
})
