import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { LocalDatabase } from '../tooling/sqlite.ts'

test('ranked migration preserves existing tickets, ledger, statistics and flags without rescoring', t => {
  const db = new LocalDatabase()
  t.after(() => db.close())
  const directory = new URL('../migrations/', import.meta.url)
  for (const name of readdirSync(directory).filter(name => /^\d{4}_.*\.sql$/.test(name) && name < '0011').sort()) db.database.exec(readFileSync(new URL(name, directory), 'utf8'))
  db.database.exec(`INSERT INTO players(id, display_name, created_at, updated_at) VALUES ('fixture', 'Synthetic player', 1, 1);
    INSERT INTO sessions(token_hash, player_id, csrf_token, created_at, last_active_at, expires_at, authenticated_at) VALUES ('hash', 'fixture', 'csrf', 1, 1, 86400001, 1);
    INSERT INTO run_tickets(id, player_id, session_hash, game_id, difficulty_id, scoring_version, issued_at, expires_at) VALUES ('legacy', 'fixture', 'hash', 'speed-unity', 'normal', 2, 1, 86400001);
    INSERT INTO submissions(id, ticket_id, player_id, client_run_id, game_id, difficulty_id, scoring_version, points, accepted_at, record_json, payload_hash, impure, review_status, run_flags)
      VALUES ('receipt', 'already-used', 'fixture', 'run', 'speed-unity', 'normal', 2, 1.4, 1, '{"original":"keep"}', 'payload', 1, 'accepted', '["suspicious","impure"]');`)
  const tables = ['submissions', 'player_statistics', 'player_bests', 'player_profiles', 'profile_scoring']
  const before = tables.map(table => db.database.prepare(`SELECT * FROM ${table}`).all())
  const oldTicket = db.database.prepare('SELECT * FROM run_tickets').get()
  db.database.exec(readFileSync(new URL('0011_ranked_authorizations.sql', directory), 'utf8'))
  for (const [i, table] of tables.entries()) assert.deepEqual(db.database.prepare(`SELECT * FROM ${table}`).all(), before[i], table)
  const ticket = db.database.prepare('SELECT * FROM run_tickets').get()!
  const { authorization_version, claimed_at, ...originalFields } = ticket
  assert.deepEqual(originalFields, { ...oldTicket })
  assert.equal(authorization_version, 0)
  assert.equal(claimed_at, null)
  assert.deepEqual(db.database.prepare('PRAGMA foreign_key_check').all(), [])
})
