import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { LocalDatabase } from '../tooling/sqlite.ts'

test('Focus scoring migration preserves historical ledger/bests, profiles, recovery receipts and lifetime totals', t => {
  const db = new LocalDatabase()
  t.after(() => db.close())
  for (const name of ['0001_accounts', '0002_player_profiles', '0003_spaced_player_names', '0004_level_rankings', '0005_memory_flags']) {
    db.database.exec(readFileSync(new URL(`../migrations/${name}.sql`, import.meta.url), 'utf8'))
  }
  db.database.exec("INSERT INTO players(id,display_name,created_at,updated_at) VALUES ('owner','Owner',1,1)")
  db.database.exec("INSERT INTO deletion_receipts VALUES ('deleted',1,2678400001)")
  db.database.exec(`INSERT INTO submissions(id,ticket_id,player_id,client_run_id,game_id,difficulty_id,scoring_version,points,accepted_at,record_json,payload_hash,impure,review_status)
    VALUES ('memory-run','memory-ticket','owner','original-run','memory-absolution','normal',1,50,1000,'{}','original-hash',0,'accepted'),
    ('speed-run','speed-ticket','owner','original-speed','speed-unity','normal',2,10,2000,'{}','original-speed-hash',0,'accepted')`)
  const tables = ['submissions', 'player_bests', 'players', 'player_profiles', 'deletion_receipts', 'sqlite_sequence']
  const before = tables.map(name => db.database.prepare(`SELECT * FROM ${name}`).all())
  const stats = db.database.prepare('SELECT * FROM player_statistics').get()!
  db.database.exec(readFileSync(new URL('../migrations/0006_focus_memory_versions.sql', import.meta.url), 'utf8'))
  assert.deepEqual(tables.map(name => db.database.prepare(`SELECT * FROM ${name}`).all()), before)
  const after = db.database.prepare('SELECT * FROM player_statistics').get()!
  assert.equal(after.skill_units, 100)
  assert.equal(after.extended_units, 100)
  for (const key of Object.keys(stats).filter(key => key !== 'skill_units' && key !== 'extended_units')) assert.equal(after[key], stats[key])
  assert.equal(db.database.prepare('SELECT COUNT(*) n FROM profile_scoring').get()!.n, 26)
  assert.deepEqual(db.database.prepare('PRAGMA foreign_key_check').all(), [])
})

test('Focus timing-version migration preserves original runs/lifetime while updating only current totals', t => {
  const db = new LocalDatabase()
  t.after(() => db.close())
  const directory = new URL('../migrations/', import.meta.url)
  for (const name of readdirSync(directory).filter(name => name.endsWith('.sql') && name < '0007').sort()) {
    db.database.exec(readFileSync(new URL(name, directory), 'utf8'))
  }
  db.database.exec("INSERT INTO players(id,display_name,created_at,updated_at) VALUES ('owner','Owner',1,1)")
  db.database.exec(`INSERT INTO submissions(id,ticket_id,player_id,client_run_id,game_id,difficulty_id,scoring_version,points,accepted_at,record_json,payload_hash,impure,review_status)
    VALUES ('cups','cups-ticket','owner','cups-run','focus-cups','normal',1,50,1000,'{}','cups-hash',0,'accepted'),
    ('counting','counting-ticket','owner','counting-run','focus-counting','normal',1,60,2000,'{}','counting-hash',0,'accepted'),
    ('jumble','jumble-ticket','owner','jumble-run','focus-jumble','normal',1,30,3000,'{}','jumble-hash',0,'accepted')`)
  const tables = ['submissions', 'player_bests', 'player_profiles', 'sqlite_sequence']
  const before = tables.map(name => db.database.prepare(`SELECT * FROM ${name}`).all())
  const stats = db.database.prepare('SELECT * FROM player_statistics').get()!
  db.database.exec(readFileSync(new URL('../migrations/0007_focus_timing_versions.sql', import.meta.url), 'utf8'))
  assert.deepEqual(tables.map(name => db.database.prepare(`SELECT * FROM ${name}`).all()), before)
  const after = db.database.prepare('SELECT * FROM player_statistics').get()!
  assert.equal(after.skill_units, 300)
  assert.equal(after.extended_units, 300)
  for (const key of Object.keys(stats).filter(key => key !== 'skill_units' && key !== 'extended_units')) assert.equal(after[key], stats[key])
  assert.deepEqual(db.database.prepare("SELECT game_id,scoring_version FROM profile_scoring WHERE game_id LIKE 'focus-%' ORDER BY game_id").all().map(row => [row.game_id, row.scoring_version]), [['focus-counting', 2], ['focus-cups', 2], ['focus-jumble', 1]])
  assert.deepEqual(db.database.prepare('PRAGMA foreign_key_check').all(), [])
})

test('game refinements migration preserves every historical partition and lifetime field', t => {
  const db = new LocalDatabase()
  t.after(() => db.close())
  const directory = new URL('../migrations/', import.meta.url)
  for (const name of readdirSync(directory).filter(name => name.endsWith('.sql') && name < '0008').sort()) db.database.exec(readFileSync(new URL(name, directory), 'utf8'))
  db.database.exec("INSERT INTO players(id,display_name,created_at,updated_at) VALUES ('owner','Owner',1,1)")
  const games = ['memory-numbers', 'memory-position', 'memory-absolution', 'focus-cups', 'focus-counting']
  for (const [i, game] of games.entries()) db.database.prepare(`INSERT INTO submissions(id,ticket_id,player_id,client_run_id,game_id,difficulty_id,scoring_version,points,accepted_at,record_json,payload_hash,impure,review_status)
    VALUES (?,?,'owner',?,?,'normal',2,10,?,'{}','original-hash',0,'accepted')`).run(`run-${i}`, `ticket-${i}`, `client-${i}`, game, 1000 + i)
  const tables = ['submissions', 'player_bests', 'players', 'player_profiles', 'sqlite_sequence', 'deletion_receipts']
  const before = tables.map(name => db.database.prepare(`SELECT * FROM ${name}`).all())
  const stats = db.database.prepare('SELECT * FROM player_statistics').get()!
  db.database.exec(readFileSync(new URL('../migrations/0008_game_refinements.sql', import.meta.url), 'utf8'))
  assert.deepEqual(tables.map(name => db.database.prepare(`SELECT * FROM ${name}`).all()), before)
  const after = db.database.prepare('SELECT * FROM player_statistics').get()!
  assert.equal(after.skill_units, 0)
  assert.equal(after.extended_units, 0)
  for (const key of Object.keys(stats).filter(key => !['skill_units', 'extended_units'].includes(key))) assert.equal(after[key], stats[key])
  for (const game of games) assert.equal(db.database.prepare('SELECT scoring_version FROM profile_scoring WHERE game_id = ?').get(game)!.scoring_version, 3)
  assert.deepEqual(db.database.prepare('PRAGMA foreign_key_check').all(), [])
})
