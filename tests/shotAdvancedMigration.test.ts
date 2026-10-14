import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { LocalDatabase } from '../tooling/sqlite.ts'

test('Shot Advanced catalog migration preserves all existing data and Shot Basic historical identity', t => {
  const db = new LocalDatabase()
  t.after(() => db.close())
  const directory = new URL('../migrations/', import.meta.url)
  for (const name of readdirSync(directory).filter(name => name.endsWith('.sql') && name < '0015').sort()) db.database.exec(readFileSync(new URL(name, directory), 'utf8'))
  db.database.exec("INSERT INTO players(id,display_name,created_at,updated_at) VALUES ('local','Local',1,1)")
  db.database.exec("INSERT INTO deletion_receipts VALUES ('deleted',1,2678400001)")
  const tables = db.database.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(row => String(row.name))
  const before = tables.map(name => db.database.prepare(`SELECT * FROM ${name}`).all())
  db.database.exec(readFileSync(new URL('0015_shot_advanced.sql', directory), 'utf8'))
  for (const [i, table] of tables.entries()) assert.deepEqual(db.database.prepare(`SELECT * FROM ${table}${table === 'profile_scoring' ? " WHERE game_id != 'physics-shot-advanced'" : ''}`).all(), before[i])
  assert.equal(db.database.prepare("SELECT scoring_version FROM profile_scoring WHERE game_id='aim-shot'").get()!.scoring_version, 1)
  assert.equal(db.database.prepare("SELECT scoring_version FROM profile_scoring WHERE game_id='physics-shot-advanced'").get()!.scoring_version, 1)
  assert.deepEqual(db.database.prepare('PRAGMA foreign_key_check').all(), [])
})

test('larger-ball rules switch current skills while preserving original submissions, bests and lifetime totals', t => {
  const db = new LocalDatabase()
  t.after(() => db.close())
  const directory = new URL('../migrations/', import.meta.url)
  for (const name of readdirSync(directory).filter(name => name.endsWith('.sql') && name < '0016').sort()) db.database.exec(readFileSync(new URL(name, directory), 'utf8'))
  db.database.exec("INSERT INTO players(id,display_name,created_at,updated_at) VALUES ('local','Local',1,1)")
  const insert = db.database.prepare(`INSERT INTO submissions(id,ticket_id,player_id,client_run_id,game_id,difficulty_id,scoring_version,points,accepted_at,record_json,payload_hash,impure,review_status)
    VALUES (?,?,'local',?,?,'normal',?,?,1,'{}','fixture',0,'accepted')`)
  insert.run('old', 'old-ticket', 'old-run', 'physics-shot-advanced', 1, 12)
  insert.run('basic', 'basic-ticket', 'basic-run', 'aim-shot', 1, 20)
  insert.run('new', 'new-ticket', 'new-run', 'physics-shot-advanced', 2, 6)
  const snapshot = (table: string) => db.database.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all().map(row => ({ ...row }))
  const submissions = snapshot('submissions')
  const bests = snapshot('player_bests')
  const before = snapshot('player_statistics')[0]
  assert.equal(before.skill_units, 320)
  db.database.exec(readFileSync(new URL('0017_shot_advanced_rules.sql', directory), 'utf8'))
  assert.deepEqual(snapshot('submissions'), submissions)
  assert.deepEqual(snapshot('player_bests'), bests)
  assert.deepEqual(snapshot('player_statistics'), [{ ...before, skill_units: 260, extended_units: 260 }])
  assert.equal(db.database.prepare("SELECT scoring_version FROM profile_scoring WHERE game_id='physics-shot-advanced'").get()!.scoring_version, 2)
  assert.equal(db.database.prepare("SELECT scoring_version FROM profile_scoring WHERE game_id='aim-shot'").get()!.scoring_version, 1)
  assert.deepEqual(db.database.prepare('PRAGMA foreign_key_check').all(), [])
})
