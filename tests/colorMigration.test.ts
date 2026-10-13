import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { LocalDatabase } from '../tooling/sqlite.ts'

test('Color catalog migration only adds its three games and preserves existing data', t => {
  const db = new LocalDatabase()
  t.after(() => db.close())
  const directory = new URL('../migrations/', import.meta.url)
  for (const name of readdirSync(directory).filter(name => name.endsWith('.sql') && name < '0009').sort()) db.database.exec(readFileSync(new URL(name, directory), 'utf8'))
  db.database.exec("INSERT INTO players(id,display_name,created_at,updated_at) VALUES ('local','Local',1,1)")
  db.database.exec("INSERT INTO deletion_receipts VALUES ('deleted',1,2678400001)")
  const names = ['players', 'player_profiles', 'player_statistics', 'submissions', 'player_bests', 'deletion_receipts', 'sqlite_sequence']
  const before = names.map(name => db.database.prepare(`SELECT * FROM ${name}`).all())
  const previousCatalog = db.database.prepare('SELECT * FROM profile_scoring ORDER BY game_id').all()
  db.database.exec(readFileSync(new URL('0009_color_games.sql', directory), 'utf8'))
  assert.deepEqual(names.map(name => db.database.prepare(`SELECT * FROM ${name}`).all()), before)
  assert.deepEqual(db.database.prepare("SELECT * FROM profile_scoring WHERE game_id NOT LIKE 'color-%' ORDER BY game_id").all(), previousCatalog)
  assert.deepEqual(db.database.prepare("SELECT game_id,scoring_version FROM profile_scoring WHERE game_id LIKE 'color-%' ORDER BY game_id").all().map(r => [r.game_id, r.scoring_version]), [['color-imposter', 1], ['color-lightness', 1], ['color-replicate', 1]])
  assert.deepEqual(db.database.prepare('PRAGMA foreign_key_check').all(), [])
})

test('Mixing migration changes only the current catalog and derived skill totals', t => {
  const db = new LocalDatabase()
  t.after(() => db.close())
  const directory = new URL('../migrations/', import.meta.url)
  for (const name of readdirSync(directory).filter(name => name.endsWith('.sql') && name < '0010').sort()) db.database.exec(readFileSync(new URL(name, directory), 'utf8'))
  db.database.exec("INSERT INTO players(id,display_name,created_at,updated_at) VALUES ('local','Local',1,1)")
  const insert = db.database.prepare("INSERT INTO submissions(id,player_id,ticket_id,client_run_id,game_id,difficulty_id,scoring_version,points,record_json,accepted_at,payload_hash,impure,review_status) VALUES (?, 'local', ?, ?, ?, ?, ?, ?, ?, 1, 'hash', 0, 'accepted')")
  for (const [id, game, mode, version, points] of [['a', 'color-imposter', 'normal', 1, 50], ['b', 'color-replicate', 'normal', 1, 20], ['c', 'color-replicate', 'hard', 1, 30]]) {
    insert.run(id, id, id, game, mode, version, points, JSON.stringify({ completedAt: '2026-10-13T00:00:00.000Z' }))
  }
  db.database.exec("INSERT INTO deletion_receipts VALUES ('deleted',1,2678400001)")
  const tables = ['players', 'player_profiles', 'submissions', 'player_bests', 'deletion_receipts', 'sqlite_sequence']
  const before = tables.map(name => db.database.prepare(`SELECT * FROM ${name}`).all())
  const stats = db.database.prepare('SELECT * FROM player_statistics').get()!
  assert.equal(stats.skill_units, 800)
  assert.equal(stats.extended_units, 1000)
  db.database.exec(readFileSync(new URL('0010_color_mixing.sql', directory), 'utf8'))
  assert.deepEqual(tables.map(name => db.database.prepare(`SELECT * FROM ${name}`).all()), before)
  const after = db.database.prepare('SELECT * FROM player_statistics').get()!
  assert.deepEqual({ ...after }, { ...stats, skill_units: 300, extended_units: 500 })
  assert.equal(db.database.prepare("SELECT scoring_version FROM profile_scoring WHERE game_id = 'color-imposter'").get()!.scoring_version, 2)
  assert.equal(db.database.prepare("SELECT scoring_version FROM profile_scoring WHERE game_id = 'color-mixing'").get()!.scoring_version, 1)
  assert.deepEqual(db.database.prepare('PRAGMA foreign_key_check').all(), [])
})
