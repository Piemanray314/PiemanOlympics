import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { LocalDatabase } from '../tooling/sqlite.ts'

test('Flexibility/Shot migration only adds catalog entries and preserves all existing data', t => {
  const db = new LocalDatabase()
  t.after(() => db.close())
  const directory = new URL('../migrations/', import.meta.url)
  for (const name of readdirSync(directory).filter(name => name.endsWith('.sql') && name < '0014').sort()) db.database.exec(readFileSync(new URL(name, directory), 'utf8'))
  db.database.exec("INSERT INTO players(id,display_name,created_at,updated_at) VALUES ('local','Local',1,1)")
  db.database.exec("INSERT INTO deletion_receipts VALUES ('deleted',1,2678400001)")
  const tables = db.database.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name != 'profile_scoring' ORDER BY name").all().map(row => String(row.name))
  const before = tables.map(name => db.database.prepare(`SELECT * FROM ${name}`).all())
  const catalog = db.database.prepare('SELECT * FROM profile_scoring ORDER BY game_id').all()
  db.database.exec(readFileSync(new URL('0014_flexibility_shot.sql', directory), 'utf8'))
  assert.deepEqual(tables.map(name => db.database.prepare(`SELECT * FROM ${name}`).all()), before)
  assert.deepEqual(db.database.prepare("SELECT * FROM profile_scoring WHERE game_id NOT IN ('focus-flexibility','aim-shot') ORDER BY game_id").all(), catalog)
  assert.deepEqual(db.database.prepare("SELECT game_id,scoring_version FROM profile_scoring WHERE game_id IN ('focus-flexibility','aim-shot') ORDER BY game_id").all().map(r => [r.game_id, r.scoring_version]), [['aim-shot', 1], ['focus-flexibility', 1]])
  assert.deepEqual(db.database.prepare('PRAGMA foreign_key_check').all(), [])
})
