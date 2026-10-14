import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { LocalDatabase } from '../tooling/sqlite.ts'

test('game anti-cheat migration preserves original envelopes, bests, lifetime totals and outstanding tickets', t => {
  const db = new LocalDatabase()
  t.after(() => db.close())
  const directory = new URL('../migrations/', import.meta.url)
  for (const name of readdirSync(directory).filter(name => /^\d{4}_.*\.sql$/.test(name) && name < '0012').sort()) db.database.exec(readFileSync(new URL(name, directory), 'utf8'))
  db.database.exec(`INSERT INTO players(id, display_name, created_at, updated_at) VALUES ('fixture', 'Synthetic player', 1, 1);
    INSERT INTO sessions(token_hash, player_id, csrf_token, created_at, last_active_at, expires_at, authenticated_at) VALUES ('hash', 'fixture', 'csrf', 1, 1, 86400001, 1);
    INSERT INTO run_tickets(id, player_id, session_hash, game_id, difficulty_id, scoring_version, issued_at, expires_at) VALUES ('legacy', 'fixture', 'hash', 'memory-numbers', 'normal', 3, 1, 86400001);
    INSERT INTO submissions(id, ticket_id, player_id, client_run_id, game_id, difficulty_id, scoring_version, points, accepted_at, record_json, payload_hash, impure, review_status, run_flags)
      VALUES ('receipt', 'used', 'fixture', 'run', 'memory-numbers', 'normal', 3, 90, 1, '{"original":"keep"}', 'payload', 1, 'accepted', '["suspicious","impure"]');`)
  const ledger = db.database.prepare('SELECT * FROM submissions').get()!
  const ticket = db.database.prepare('SELECT * FROM run_tickets').get()!
  const statistics = db.database.prepare('SELECT * FROM player_statistics').get()!
  const bests = db.database.prepare('SELECT * FROM player_bests').all()
  db.database.exec(readFileSync(new URL('0012_game_anti_cheat.sql', directory), 'utf8'))
  const { behavior_flags, ...original } = db.database.prepare('SELECT * FROM submissions').get()!
  assert.deepEqual(original, { ...ledger })
  assert.equal(behavior_flags, '[]')
  const { anti_cheat_version, ...originalTicket } = db.database.prepare('SELECT * FROM run_tickets').get()!
  assert.deepEqual(originalTicket, { ...ticket })
  assert.equal(anti_cheat_version, 0)
  const updated = db.database.prepare('SELECT * FROM player_statistics').get()!
  assert.deepEqual({ ...updated, skill_units: statistics.skill_units, extended_units: statistics.extended_units }, { ...statistics })
  assert.equal(updated.skill_units, 0)
  assert.deepEqual(db.database.prepare('SELECT * FROM player_bests').all(), bests)
  assert.equal(db.database.prepare("SELECT scoring_version FROM profile_scoring WHERE game_id = 'memory-numbers'").get()!.scoring_version, 4)
  assert.deepEqual(db.database.prepare('PRAGMA foreign_key_check').all(), [])
})
