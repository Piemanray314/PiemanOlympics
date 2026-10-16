// Synthetic local fixture using approved geometry and accepted launch inputs.
import { physicsReplayGame, defaultPhysicsGameId } from '../worker/physicsReplayGames.ts'
import { ENGINE_VERSION, PHYSICS_REVISION, precise } from '../src/games/physics/shared/eliminateLogic.ts'
import type { Difficulty } from '../src/games/physics/shared/eliminateLogic.ts'
import { initializePhysics, Simulation } from '../src/games/physics/shared/eliminatePhysics.ts'
import type { GameRecord } from '../src/games/physics/shared/eliminateRecords.ts'

export async function physicsReplayFixture(gameId: string = defaultPhysicsGameId, difficulty: Difficulty = 'normal'): Promise<GameRecord> {
  await initializePhysics()
  const game = physicsReplayGame(gameId)
  const setup = game.createSetup(difficulty)
  const simulation = new Simulation(setup)
  const shots: GameRecord['details']['shots'] = []
  let seed = 84653
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32 }
  try {
    if (gameId === defaultPhysicsGameId) {
      const inputs = [
        { tick: 0, radius: 8, massIndex: 6, start: { x: 40, y: 58 }, release: { x: -10, y: 63 } },
        { tick: 90, radius: 8, massIndex: 6, start: { x: 110, y: 62 }, release: { x: 160, y: 57 } },
      ]
      for (let i = 0; i < 600 && simulation.remaining; i++) {
        for (const shot of inputs.filter(s => s.tick === simulation.tick)) {
          if (!simulation.launch(shot)) throw Error('Synthetic fixture shot was obstructed')
          shots.push(shot)
        }
        simulation.step()
      }
    } else {
      for (let i = 0; i < 40 && simulation.remaining; i++) {
        const targets = simulation.views().filter(o => o.kind === 'block')
        const target = targets[Math.floor(random() * targets.length)]
        for (let attempt = 0; attempt < 16; attempt++) {
          const radius = i < 15 ? 8 : 2
          const side = attempt % 2 ? 1 : -1
          const start = precise({ x: target.x + side * (target.width / 2 + radius + 2 + attempt), y: Math.max(radius, Math.min(100 - radius, target.y - attempt * 0.5)) })
          const dx = target.x - start.x, dy = target.y - start.y
          const length = Math.sqrt(dx * dx + dy * dy) || 1
          const shot = { tick: simulation.tick, radius, massIndex: 6, ...(/^physics-eliminate-(pillars|chungus|control|office-building)$/.test(gameId) ? { explosive: true } : {}), start, release: precise({ x: start.x - dx / length * 50, y: start.y - dy / length * 50 }) }
          if (simulation.launch(shot)) { shots.push(shot); break }
        }
        for (let tick = 0; tick < 180 && simulation.remaining; tick++) simulation.step()
      }
    }
    if (simulation.remaining) throw Error('Synthetic fixture did not clear: ' + gameId + '/' + difficulty)
    const completedAt = new Date(Date.now() - 1000).toISOString()
    const record: GameRecord = { runId: crypto.randomUUID(), gameId, difficultyId: difficulty, scoringVersion: game.metadata.scoringVersion,
      score: 0, completedAt, details: { engineVersion: ENGINE_VERSION, physicsRevision: PHYSICS_REVISION, setup, shots,
        tick: simulation.tick, cost: simulation.totalCost, cleared: simulation.cleared, status: 'cleared',
        startedAt: new Date(Date.parse(completedAt) - simulation.tick / 60 * 1000).toISOString(), finishedAt: completedAt, verification: 'unverified' } }
    record.score = game.recordPoints(record)
    return record
  } finally { simulation.free() }
}
