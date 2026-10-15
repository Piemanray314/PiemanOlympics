// Optional disposable browser fixtures. Never imported by the application/Worker.
import type { LocalDatabase } from './sqlite.ts'
import { physicsReplayFixture } from './physicsReplayFixture.ts'
import { canonical, hash } from '../worker/security.ts'
import { physicsVersionKey } from '../worker/physicsReplays.ts'

export async function seedPhysicsReplayBrowserFixture(db: LocalDatabase) {
  const record = await physicsReplayFixture()
  const version = await physicsVersionKey()
  for (const label of ['Valid_replay', 'Invalid_replay', 'Old_replay']) {
    const player = crypto.randomUUID(), now = Date.now()
    await db.prepare('INSERT INTO players(id, display_name, created_at, updated_at) VALUES (?, ?, ?, ?)').bind(player, label, now, now).run()
    await db.prepare('UPDATE player_profiles SET username = ? WHERE player_id = ?').bind(label, player).run()
    const value = structuredClone(record)
    value.runId = crypto.randomUUID()
    if (label === 'Invalid_replay') value.details.tick++
    const text = canonical(value)
    await db.prepare(`INSERT INTO physics_replays(id, player_id, game_id, difficulty_id, version_key, client_run_id, points, cost, completed_at, accepted_at, record_json, payload_hash)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(crypto.randomUUID(), player, value.gameId, value.difficultyId, label === 'Old_replay' ? 'old-fixture' : version, value.runId, value.score, value.details.cost,
        value.completedAt, now, text, await hash(text)).run()
  }
  process.stdout.write(`Synthetic physics fixtures: ${record.details.tick} steps, ${record.details.shots.length} shots, ${record.details.cost} cost\n`)
}
