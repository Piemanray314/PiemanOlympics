import assert from 'node:assert/strict'
import test from 'node:test'
import { createSetup, ENGINE_VERSION, points } from './logic.ts'
import { currentRecord, currentVersion, replayMatches } from './verification.ts'
import type { GameRecord } from './records.ts'
import { Playback } from './playback.ts'
import { initializePhysics, Simulation } from './physics.ts'

test('replay verification checks cleared state, cost, points, end tick and exact approved configuration', () => {
  for (const difficulty of ['normal', 'hard', 'pieman'] as const) {
    const r: GameRecord = { runId: 'verification-fixture', gameId: 'physics-eliminate-basic', difficultyId: difficulty, scoringVersion: 6, score: points(difficulty, 1), completedAt: '2026-10-15T00:00:10.000Z', details: {
      engineVersion: ENGINE_VERSION, physicsRevision: 1, setup: createSetup(difficulty), shots: [{ tick: 0, radius: 2, massIndex: 0, start: { x: 20, y: 20 }, release: { x: 10, y: 20 } }],
      tick: 600, cost: 1, cleared: 23, status: 'cleared', startedAt: '2026-10-15T00:00:00.000Z', finishedAt: '2026-10-15T00:00:10.000Z', verification: 'unverified',
    } }
    const result = { tick: 600, cost: 1, cleared: 23 }
    assert(currentRecord(r)); assert(replayMatches(r, result))
    assert(!replayMatches(r, { ...result, cleared: 22 }))
    assert(!replayMatches(r, { ...result, cost: 2 }))
    assert(!replayMatches(r, { ...result, tick: 601 }))
    r.score++; assert(!replayMatches(r, result)); r.score--
    const oldMass = structuredClone(r)
    delete oldMass.details.setup.settings.massMultipliers
    assert(!currentRecord(oldMass))
    assert(replayMatches(oldMass, result))
    r.details.setup.settings.gravity--; assert(!currentRecord(r))
  }
  const fingerprint = currentVersion()
  assert(fingerprint.includes('bridge-stack-4') && fingerprint.includes('0.21.0') && fingerprint.includes('"scoring":6'))
})

test('visible replays reject inputs after the first clear and late claimed completion', async () => {
  await initializePhysics()
  const setup = createSetup()
  setup.level = { id: 'disposable-falling-block', platforms: [], blocks: [{ x: 20, y: 99, width: 1, height: 1 }] }
  const simulation = new Simulation(setup)
  while (simulation.remaining) simulation.step()
  const tick = simulation.tick
  simulation.free()
  for (const [endTick, shots] of [
    [tick + 1, []],
    [tick, [{ tick, radius: 2, massIndex: 0, start: { x: 50, y: 20 }, release: { x: 40, y: 20 } }]],
  ] as const) {
    const player = new Playback(setup, shots, endTick)
    try { assert.throws(() => { while (!player.finished) player.step() }, /after the level was cleared/) }
    finally { player.free() }
  }
})
