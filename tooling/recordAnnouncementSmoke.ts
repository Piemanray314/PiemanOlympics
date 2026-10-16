// Disposable native workerd/D1 verification only. No Discord request is made.
// Start explicit wrangler.local.jsonc on port 8791 with PUBLIC_ORIGIN overridden
// to http://localhost:8791, RECORD_ANNOUNCEMENTS_ENABLED=true and an EMPTY webhook
// ID pin; use --persist-to .wrangler/record-announcements/native-d1 throughout.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { hash, randomToken } from '../worker/security.ts'
import { evidenceFixture } from './evidenceFixture.ts'
import { minimumRunDuration } from '../worker/runDuration.ts'
import type { RunRecord } from '../src/types/records.ts'

const config = JSON.parse(readFileSync('wrangler.local.jsonc', 'utf8'))
assert.equal(config.vars.APP_ENV, 'local')
assert.equal(config.vars.DISCORD_RECORD_WEBHOOK_ID, '', 'Native tests must never send to Discord')
assert.equal(config.d1_databases[0].database_id, '00000000-0000-0000-0000-000000000000')
const base = 'http://localhost:8791'
const path = resolve('.wrangler/record-announcements/native-smoke.sql')
mkdirSync(resolve('.wrangler/record-announcements'), { recursive: true })
function sql(query: string): { results: Record<string, unknown>[] }[] {
  writeFileSync(path, query)
  return JSON.parse(execFileSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'd1', 'execute', 'pieman-olympics-local', '--local', '--config', 'wrangler.local.jsonc',
    '--persist-to', '.wrangler/record-announcements/native-d1', '--file', path, '--json'], {
    encoding: 'utf8', env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_LOG_PATH: resolve('.wrangler/record-announcements/native.log'), XDG_CONFIG_HOME: resolve('.wrangler/record-announcements/config') },
  }))
}
const id = crypto.randomUUID()
const token = randomToken()
const sessionHash = await hash(token)
const now = Date.now()
sql(`INSERT INTO players(id, display_name, created_at, updated_at) VALUES ('${id}', 'Synthetic native record test', ${now}, ${now});
  INSERT INTO sessions(token_hash, player_id, csrf_token, created_at, last_active_at, expires_at, authenticated_at)
    VALUES ('${sessionHash}', '${id}', 'csrf', ${now}, ${now}, ${now + 86400000}, ${now});`)
async function request(pathname: string, payload: unknown) {
  const response = await fetch(base + pathname, { method: 'POST', headers: { Origin: base, Cookie: `po_local_session=${token}`, 'X-CSRF-Token': 'csrf', 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
  return { status: response.status, data: await response.json() as { submissionId?: string; error?: string } }
}
const events = () => sql(`SELECT e.* FROM discord_record_events e JOIN submissions s ON s.id = e.submission_id WHERE s.player_id = '${id}' ORDER BY e.sequence`)[0].results
async function prepare(record: RunRecord) {
  const ticketId = crypto.randomUUID()
  const age = now - minimumRunDuration(record) - 1000
  sql(`INSERT INTO run_tickets(id, player_id, session_hash, game_id, difficulty_id, scoring_version, issued_at, expires_at, authorization_version, anti_cheat_version, claimed_at)
    VALUES ('${ticketId}', '${id}', '${sessionHash}', '${record.gameId}', '${record.difficultyId}', ${record.scoringVersion}, ${age}, ${now + 86400000}, 1, 1, ${age});`)
  return { ticketId, record }
}
try {
  const number = String(sql(`SELECT CAST(account_number AS TEXT) number FROM player_profiles WHERE player_id = '${id}'`)[0].results[0].number)
  const numberedResponse = await fetch(`${base}/api/v1/players/user/${number}`)
  assert.equal(numberedResponse.status, 200)
  const numbered = await numberedResponse.json() as { id: string; accountNumber: string }
  assert.equal(numbered.id, id)
  assert.equal(numbered.accountNumber, number)
  assert.deepEqual(await (await fetch(`${base}/api/v1/players/${id}`)).json(), numbered)
  assert.equal((await fetch(`${base}/api/v1/players/user/01`)).status, 400)
  const { record } = await evidenceFixture('speed/spam')
  const first = await request('/api/v1/submissions', await prepare(record))
  assert.equal(first.status, 201, JSON.stringify(first.data))
  assert.equal(events().length, 0, 'An empty leaderboard does not announce its first score')
  const improved: RunRecord = { ...record, runId: crypto.randomUUID(), score: 3, details: { inputs: 12, durationMs: 10000 }, telemetry: { clicks: Array.from({ length: 12 }, (_, i) => i * 800), incorrect: 0, presses: [] } }
  const input = await prepare(improved)
  const responses = await Promise.all(Array.from({ length: 6 }, () => request('/api/v1/submissions', input)))
  assert(responses.every(response => [200, 201].includes(response.status)), JSON.stringify(responses))
  assert.equal(new Set(responses.map(response => response.data.submissionId)).size, 1)
  assert.equal(events().length, 1)
  assert.equal(events()[0].previous_score, 2.5)
  assert.equal(events()[0].new_score, 3)
  assert.equal(events()[0].state, 'pending')
  for (const pathname of ['/api/v1/leaderboards?gameId=speed-spam&difficultyId=normal&scoringVersion=2&period=all-time', '/api/v1/player-rankings?metric=skill']) {
    const response = await fetch(base + pathname)
    assert.equal(response.status, 200)
    const board = await response.json() as { entries: { player: { id: string; accountNumber: string } }[] }
    assert.equal(board.entries.find(entry => entry.player.id === id)?.player.accountNumber, number)
  }
  const tie = await request('/api/v1/submissions', await prepare({ ...improved, runId: crypto.randomUUID() }))
  assert.equal(tie.status, 201, JSON.stringify(tie.data))
  const flagged = await request('/api/v1/submissions', await prepare({ ...improved, runId: crypto.randomUUID(), impure: true, score: 4, details: { inputs: 16, durationMs: 10000 }, telemetry: { clicks: Array.from({ length: 16 }, (_, i) => i * 600), incorrect: 0, presses: [] } }))
  assert.equal(flagged.status, 201, JSON.stringify(flagged.data))
  assert.equal(events().length, 1)
  const bad = await request('/api/v1/submissions', await prepare({ ...improved, runId: crypto.randomUUID(), telemetry: {} }))
  assert.equal(bad.status, 400)
  assert.equal(events().length, 1)
  const schedule = await fetch(`${base}/cdn-cgi/local/scheduled`)
  assert(schedule.ok)
  assert.equal(events()[0].state, 'pending', 'An empty webhook pin disables external sends')
  assert.deepEqual(sql('PRAGMA foreign_key_check')[0].results, [])
  console.log('Native workerd/D1: numbered profiles/boards, first score, self improvement, six concurrent retries, tie, flag, rejected evidence and scheduled recovery passed; no Discord sends')
} finally {
  // Only this disposable synthetic local player and its cascading ledger/outbox.
  sql(`DELETE FROM players WHERE id = '${id}';`)
  assert.equal(events().length, 0)
}
