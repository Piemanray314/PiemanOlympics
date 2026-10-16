// Disposable native workerd/D1 checks. Use only explicit wrangler.local.jsonc,
// port 8793, --test-scheduled and --persist-to .wrangler/physics-replays/native-d1.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { physicsReplayFixture } from './physicsReplayFixture.ts'
import { physicsReplayGames } from '../worker/physicsReplayGames.ts'
import { physicsVersionKey } from '../worker/physicsReplays.ts'
import { hash, randomToken } from '../worker/security.ts'
import { tabAuthenticationProof } from '../worker/tabAuthentication.ts'
import { validateRecord } from '../src/games/physics/eliminate-basic/records.ts'
import { Playback } from '../src/games/physics/eliminate-basic/playback.ts'
import { replayMatches } from '../src/games/physics/eliminate-basic/verification.ts'
import type { PhysicsReplayBoard, PhysicsReplayDetail } from '../src/types/physicsReplay.ts'

const config = JSON.parse(readFileSync('wrangler.local.jsonc', 'utf8'))
assert.equal(config.vars.APP_ENV, 'local')
assert.equal(config.vars.RECORD_ANNOUNCEMENTS_ENABLED, 'false')
assert.equal(config.d1_databases[0].database_id, '00000000-0000-0000-0000-000000000000')
const directory = resolve('.wrangler/physics-replays')
mkdirSync(directory, { recursive: true })
function sql(query: string): { results: Record<string, unknown>[] }[] {
  const file = resolve(directory, 'native-smoke.sql')
  writeFileSync(file, query)
  return JSON.parse(execFileSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'd1', 'execute', 'pieman-olympics-local', '--local', '--config', 'wrangler.local.jsonc',
    '--persist-to', '.wrangler/physics-replays/native-d1', '--file', file, '--json'], { encoding: 'utf8',
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_LOG_PATH: resolve(directory, 'native.log'), XDG_CONFIG_HOME: resolve(directory, 'config') },
  }))
}
const users = await Promise.all([false, true, ...physicsReplayGames.slice(1).map(() => false)].map(async moderator => ({ id: crypto.randomUUID(), token: randomToken(), csrf: randomToken(), moderator, authenticatedAt: Date.now() })))
for (const user of users) {
  const now = user.authenticatedAt
  sql(`INSERT INTO players(id, display_name, created_at, updated_at) VALUES ('${user.id}', 'Synthetic replay smoke', ${now}, ${now});
    INSERT INTO player_identities(id, player_id, provider_key, provider_subject, linked_at) VALUES ('${crypto.randomUUID()}', '${user.id}', 'discord', '${user.moderator ? 'local-moderator-fixture' : user.id}', ${now});
    INSERT INTO sessions(token_hash, player_id, csrf_token, created_at, last_active_at, expires_at, authenticated_at)
      VALUES ('${await hash(user.token)}', '${user.id}', '${user.csrf}', ${now}, ${now}, ${now + 86400000}, ${now});`)
}
const base = 'http://localhost:8793'
async function request(path: string, input?: unknown, user?: typeof users[number]) {
  return fetch(base + path, { method: input === undefined ? 'GET' : 'POST', headers: { Origin: 'http://localhost:5173', 'Content-Type': 'application/json',
    ...(user ? { Cookie: `po_local_session=${user.token}`, 'X-CSRF-Token': user.csrf, 'X-Reauthentication-Token': await tabAuthenticationProof(await hash(user.token), user.authenticatedAt) } : {}) }, ...(input === undefined ? {} : { body: JSON.stringify(input) }) })
}
try {
  const record = await physicsReplayFixture(), versionKey = await physicsVersionKey()
  const payload = { record, versionKey }
  assert.equal((await request('/api/v1/physics-replays', payload)).status, 401)
  assert.equal((await request('/api/v1/physics-replays', { ...payload, record: { ...record, score: 75 } }, users[0])).status, 400)
  for (let i = 0; i < 2; i++) assert.equal((await request('/api/v1/physics-replays', payload, users[0])).status, 200)
  const board = await (await request('/api/v1/physics-replays?difficulty=normal')).json() as PhysicsReplayBoard
  assert.equal(board.entries.length, 1)
  const row = board.entries[0]
  assert.equal(row.validation, 'unverified')
  const detail = await (await request(`/api/v1/physics-replays/${row.id}`)).json() as PhysicsReplayDetail
  assert(validateRecord(detail.record))
  const player = new Playback(detail.record.details.setup, detail.record.details.shots, detail.record.details.tick)
  let matches: boolean
  try { while (!player.finished) player.step(); matches = replayMatches(detail.record, player.simulation.signature()) }
  finally { player.free() }
  assert(matches)
  const report = { payloadHash: detail.payloadHash, versionKey: detail.versionKey, validation: 'validated' }
  assert.equal((await request(`/api/v1/physics-replays/${row.id}/validation`, report, users[0])).status, 403)
  assert.equal((await request(`/api/v1/physics-replays/${row.id}/validation`, report, users[1])).status, 200)
  const validated = await (await request('/api/v1/physics-replays?difficulty=normal')).json() as PhysicsReplayBoard
  assert.equal(validated.entries[0].validation, 'validated')
  sql(`UPDATE physics_replays SET version_key = 'old-native-fixture' WHERE id = '${row.id}';`)
  const old = await (await request('/api/v1/physics-replays?difficulty=normal')).json() as PhysicsReplayBoard
  assert.equal(old.entries.length, 0)
  assert.equal(old.oldEntries[0].oldVersion, true)
  sql(`UPDATE physics_replays SET old_since = ${Date.now() - 7 * 86400000 - 1000} WHERE id = '${row.id}';`)
  const scheduled = await fetch(`${base}/__scheduled?cron=0+*+*+*+*`)
  assert(scheduled.ok)
  assert.equal(sql('SELECT COUNT(*) n FROM physics_replays;')[0].results[0].n, 0)
  assert.deepEqual(sql('PRAGMA foreign_key_check;')[0].results, [])
  for (const [index, game] of physicsReplayGames.entries()) for (const mode of ['normal', 'hard', 'pieman'] as const) {
    const owner = users[index === 0 ? 0 : index + 1]
    const record = await physicsReplayFixture(game.metadata.id, mode)
    const versionKey = await physicsVersionKey(game.metadata.id)
    assert(game.validateRecord(record))
    const payload = { record, versionKey }
    for (let retry = 0; retry < 2; retry++) assert.equal((await request('/api/v1/physics-replays', payload, owner)).status, 200)
    const board = await (await request('/api/v1/physics-replays?' + new URLSearchParams({ gameId: game.metadata.id, difficulty: mode }))).json() as PhysicsReplayBoard
    assert.equal(board.gameId, game.metadata.id)
    assert.equal(board.entries.length, 1)
    const detail = await (await request('/api/v1/physics-replays/' + board.entries[0].id)).json() as PhysicsReplayDetail
    assert(game.validateRecord(detail.record))
    const player = new Playback(detail.record.details.setup, detail.record.details.shots, detail.record.details.tick)
    try { while (!player.finished) player.step(); assert.equal(player.simulation.totalCost, record.details.cost); assert.equal(player.simulation.remaining, 0) }
    finally { player.free() }
    const report = { payloadHash: detail.payloadHash, versionKey, validation: 'validated' }
    assert.equal((await request('/api/v1/physics-replays/' + detail.entry.id + '/validation', report, owner)).status, 403)
    assert.equal((await request('/api/v1/physics-replays/' + detail.entry.id + '/validation', report, users[1])).status, 200)
  }
  console.log('Native workerd/D1 all Eliminate games: actual clear replays, upload/retry, points, moderator-only attestation, version expiry and scheduled pruning passed. No remote data or Discord calls.')
} finally {
  sql(`DELETE FROM players WHERE id IN (${users.map(user => "'" + user.id + "'").join(', ')});`)
}
