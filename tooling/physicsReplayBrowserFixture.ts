// Optional disposable browser fixtures. Never imported by the application/Worker.
import type { LocalDatabase } from './sqlite.ts'
import { physicsReplayFixture } from './physicsReplayFixture.ts'
import { canonical, hash } from '../worker/security.ts'
import { physicsReplayGames } from '../worker/physicsReplayGames.ts'
import { physicsVersionKey } from '../worker/physicsReplays.ts'

export async function seedPhysicsReplayBrowserFixture(db: LocalDatabase) {
  for (const game of physicsReplayGames) for (const difficulty of ['normal', 'pieman'] as const) {
    const record = await physicsReplayFixture(game.metadata.id, difficulty)
    const version = await physicsVersionKey(game.metadata.id)
    for (const label of ['Valid_replay', 'Invalid_replay', 'Points_replay', 'Old_replay']) {
      const player = crypto.randomUUID(), now = Date.now()
      await db.prepare('INSERT INTO players(id, display_name, created_at, updated_at) VALUES (?, ?, ?, ?)').bind(player, label, now, now).run()
      await db.prepare('UPDATE player_profiles SET username = ? WHERE player_id = ?').bind(label.replace('_replay', '') + '_' + game.metadata.id.split('-').at(-1) + '_' + difficulty[0].toUpperCase(), player).run()
      const value = structuredClone(record)
      value.runId = crypto.randomUUID()
      if (label === 'Invalid_replay') value.details.tick++
      const text = canonical(value)
      await db.prepare(`INSERT INTO physics_replays(id, player_id, game_id, difficulty_id, version_key, client_run_id, points, cost, completed_at, accepted_at, record_json, payload_hash)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(crypto.randomUUID(), player, value.gameId, value.difficultyId, label === 'Old_replay' ? 'old-fixture' : version, value.runId, value.score + (label === 'Points_replay' ? 1 : 0), value.details.cost,
          value.completedAt, now, text, await hash(text)).run()
    }
  }
  process.stdout.write(`Synthetic physics fixtures for all four Eliminate games\n`)
}
