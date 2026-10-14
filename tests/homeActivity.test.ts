import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { LocalDatabase } from '../tooling/sqlite.ts'
import { activity } from '../worker/activity.ts'
import type { Env } from '../worker/platform.ts'

async function fixture(beforeMigration = false) {
  const db = new LocalDatabase()
  const directory = new URL('../migrations/', import.meta.url)
  for (const name of readdirSync(directory).filter(n => /^\d{4}_.*\.sql$/.test(n) && (!beforeMigration || n < '0013')).sort()) db.database.exec(readFileSync(new URL(name, directory), 'utf8'))
  const env: Env = { DB: db, APP_ENV: 'local', PUBLIC_ORIGIN: 'http://localhost:8787', LOCAL_DEVELOPMENT: 'true', SUBMISSIONS_ENABLED: 'true' }
  for (const id of ['a', 'b', 'c']) await db.prepare('INSERT INTO players(id, display_name, avatar_url, created_at, updated_at) VALUES (?, ?, ?, 1, 1)').bind(id, 'Private Discord name', 'https://example.com/avatar.png').run()
  const run = async (id: string, player: string, score: number, at: number, status = 'accepted', game = 'speed-unity', difficulty = 'normal', version = 2) => {
    await db.prepare(`INSERT INTO submissions(id, ticket_id, player_id, client_run_id, game_id, difficulty_id, scoring_version, points, accepted_at, record_json, payload_hash, impure, review_status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`).bind(id, 'ticket-' + id, player, 'run-' + id, game, difficulty, version, score, at, JSON.stringify({ original: id, completedAt: new Date(at).toISOString() }), 'hash-' + id, status).run()
  }
  return { db, env, run, migrate: () => db.database.exec(readFileSync(new URL('0013_home_activity.sql', directory), 'utf8')) }
}

test('activity migration reconstructs retained records and preserves original scoring, bests and statistics', async t => {
  const f = await fixture(true)
  t.after(() => f.db.close())
  await f.run('first', 'a', 10, 100)
  await f.run('tie', 'b', 10, 110)
  await f.run('lower', 'a', 8, 120)
  await f.run('record', 'b', 12, 130)
  await f.run('new-mode', 'a', 0, 140, 'accepted', 'speed-unity', 'hard')
  const originals = f.db.database.prepare('SELECT * FROM submissions ORDER BY id').all()
  const bests = f.db.database.prepare('SELECT * FROM player_bests ORDER BY rowid').all()
  const stats = f.db.database.prepare('SELECT * FROM player_statistics ORDER BY player_id').all()
  f.migrate()
  const updated = f.db.database.prepare('SELECT * FROM submissions ORDER BY id').all()
  assert.deepEqual(updated.map(r => Object.fromEntries(Object.entries(r).filter(([key]) => !['game_rank', 'leaderboard_record'].includes(key)))), originals.map(r => ({ ...r })))
  assert.deepEqual(updated.map(r => [r.id, r.game_rank, r.leaderboard_record]), [
    ['first', 1, 1], ['lower', 2, 0], ['new-mode', 1, 1], ['record', 1, 1], ['tie', 2, 0],
  ])
  assert.deepEqual(f.db.database.prepare('SELECT * FROM player_bests ORDER BY rowid').all(), bests)
  assert.deepEqual(f.db.database.prepare('SELECT * FROM player_statistics ORDER BY player_id').all(), stats)
  assert.deepEqual(f.db.database.prepare('PRAGMA foreign_key_check').all(), [])
})

test('new records survive overtakes and restoration, and tied or lower personal scores do not become records', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  await f.run('first', 'a', 10, 100)
  await f.run('tie', 'b', 10, 110)
  await f.run('overtake', 'b', 15, 120)
  await f.run('own-tie', 'b', 15, 130)
  await f.run('lower', 'b', 14, 140)
  await f.run('pending', 'c', 20, 150, 'pending-review')
  const rows = await activity(f.env)
  assert.deepEqual(rows.records.map(r => r.id), ['overtake', 'first'])
  assert(rows.records.every(r => r.gameRank === 1))
  assert.equal(rows.runs.find(r => r.id === 'tie')!.gameRank, 2)
  await f.db.prepare("UPDATE submissions SET review_status = 'rejected' WHERE id = 'first'").run()
  assert(!(await activity(f.env)).records.some(r => r.id === 'first'))
  await f.db.prepare("UPDATE submissions SET review_status = 'accepted' WHERE id = 'first'").run()
  assert((await activity(f.env)).records.some(r => r.id === 'first' && r.gameRank === 1))
  await f.db.prepare("UPDATE submissions SET review_status = 'accepted' WHERE id = 'pending'").run()
  assert.equal((await activity(f.env)).records[0].id, 'pending')
  assert.equal(f.db.database.prepare("SELECT leaderboard_record FROM submissions WHERE id = 'own-tie'").get()!.leaderboard_record, 0)
})

test('feeds limit to ten, isolate versions/difficulties, mask suppressed profiles and exclude suspended/hidden runs', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  for (let i = 0; i < 13; i++) await f.run('run-' + i, 'a', i, 100 + i)
  await f.run('hard', 'b', 1, 120, 'accepted', 'speed-unity', 'hard')
  await f.run('legacy', 'b', 1, 121, 'accepted', 'speed-unity', 'normal', 1)
  await f.run('hidden', 'c', 50, 130, 'hidden')
  await f.run('suspended', 'c', 50, 131)
  await f.db.prepare("UPDATE players SET status = 'suspended' WHERE id = 'c'").run()
  await f.db.prepare("UPDATE players SET profile_suppressed = 1 WHERE id = 'b'").run()
  const feeds = await activity(f.env)
  assert.equal(feeds.runs.length, 10)
  assert.equal(feeds.records.length, 10)
  assert.deepEqual(feeds.runs.slice(0, 2).map(r => [r.id, r.gameRank]), [['legacy', 1], ['hard', 1]])
  assert.equal(feeds.runs[0].player.displayName, 'Player')
  assert.equal(feeds.runs[0].player.avatarUrl, null)
  assert.equal(typeof feeds.runs[0].player.skillRank, 'number')
  assert(!JSON.stringify(feeds).includes('Private Discord name'))
  assert(!JSON.stringify(feeds).includes('payload_hash'))
  assert(feeds.runs.every(r => r.id !== 'hidden' && r.id !== 'suspended'))
  const plan = f.db.database.prepare("EXPLAIN QUERY PLAN SELECT id FROM submissions WHERE review_status = 'accepted' AND leaderboard_record = 1 ORDER BY accepted_at DESC, id DESC LIMIT 10").all()
  assert(plan.some(r => String(r.detail).includes('submissions_latest_records')))
})

test('same-millisecond ordering, concurrent inserts and repeat status writes retain deterministic achievements', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  await Promise.all([f.run('z-first', 'a', 10, 100), f.run('a-tie', 'b', 10, 100)])
  let feeds = await activity(f.env)
  assert.equal(feeds.records.length, 2)
  assert(feeds.records.every(r => r.gameRank === 1))
  await f.db.prepare("UPDATE submissions SET review_status = 'accepted' WHERE id = 'z-first'").run()
  feeds = await activity(f.env)
  assert.equal(feeds.records.find(r => r.id === 'z-first')!.gameRank, 1)
  assert.equal(f.db.database.prepare('SELECT COUNT(*) n FROM submissions').get()!.n, 2)
})

test('an empty or entirely ineligible population produces empty public feeds', async t => {
  const f = await fixture()
  t.after(() => f.db.close())
  assert.deepEqual(await activity(f.env), { runs: [], records: [] })
  await f.run('pending', 'a', 10, 100, 'pending-review')
  await f.run('rejected', 'b', 20, 110, 'rejected')
  assert.deepEqual(await activity(f.env), { runs: [], records: [] })
})
