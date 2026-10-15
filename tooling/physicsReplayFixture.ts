// Synthetic local fixture using the real approved level and accepted launch inputs.
import { createSetup, ENGINE_VERSION, points } from '../src/games/physics/eliminate-basic/logic.ts'
import { initializePhysics, Simulation } from '../src/games/physics/eliminate-basic/physics.ts'
import type { GameRecord } from '../src/games/physics/eliminate-basic/records.ts'

export async function physicsReplayFixture(): Promise<GameRecord> {
  await initializePhysics()
  const setup = createSetup()
  const simulation = new Simulation(setup)
  const shots: GameRecord['details']['shots'] = []
  try {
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
    if (simulation.remaining) throw Error('Synthetic fixture did not clear')
    const completedAt = new Date(Date.now() - 1000).toISOString()
    return { runId: crypto.randomUUID(), gameId: 'physics-eliminate-basic', difficultyId: 'normal', scoringVersion: 6,
      score: points('normal', simulation.totalCost), completedAt, details: { engineVersion: ENGINE_VERSION, physicsRevision: 1, setup, shots,
        tick: simulation.tick, cost: simulation.totalCost, cleared: simulation.cleared, status: 'cleared',
        startedAt: new Date(Date.parse(completedAt) - simulation.tick / 60 * 1000).toISOString(), finishedAt: completedAt, verification: 'unverified' } }
  } finally { simulation.free() }
}
