import assert from 'node:assert/strict'
import test from 'node:test'
import { ENGINE_VERSION, PHYSICS_REVISION, precise, validSetup } from '../../src/games/physics/shared/eliminateLogic.ts'
import type { Difficulty, Setup, Shot } from '../../src/games/physics/shared/eliminateLogic.ts'
import { initializePhysics, replay, Simulation } from '../../src/games/physics/shared/eliminatePhysics.ts'
import { Playback } from '../../src/games/physics/shared/eliminatePlayback.ts'
import type { createEliminateRecords, GameRecord } from '../../src/games/physics/shared/eliminateRecords.ts'
import type { GameMetadata } from '../../src/types/game.ts'

export function testLevelPhysics(createSetup: (mode?: Difficulty) => Setup, points: (mode: Difficulty, cost: number) => number, targets: readonly number[], completionShot: { explosive?: boolean } = {}) {
  test('approved cost targets, zero floor, materials and detached setup snapshots', () => {
    for (const [i, mode] of (['normal', 'hard', 'pieman'] as const).entries()) {
      assert.equal(points(mode, targets[i]), 60 + i * 20)
      assert.equal(points(mode, targets[i] - 1), 61 + i * 20)
      assert.equal(points(mode, targets[i] + 1), 59 + i * 20)
      assert.equal(points(mode, 0), targets[i] + 60 + i * 20)
      assert.equal(points(mode, 10000), 0)
      const setup = createSetup(mode)
      assert(validSetup(setup))
      for (const block of setup.level.blocks) {
        assert.equal(block.density, [0.5, 0.75, 1][i])
        assert.equal(block.material, ['green', 'yellow', 'red'][i])
      }
      const original = createSetup(mode)
      setup.level.blocks[0].x = -100
      setup.level.platforms[0].width = 999
      setup.settings.gravity = 1
      assert.deepEqual(createSetup(mode), original)
    }
  })
  test('rectangles fit the grid without starting overlaps, remain standing and replay deterministically in every difficulty', async () => {
    await initializePhysics()
    for (const mode of ['normal', 'hard', 'pieman'] as const) {
      const setup = createSetup(mode)
      const all = [...setup.level.platforms, ...setup.level.blocks]
      for (const [i, a] of all.entries()) {
        assert(a.x - a.width / 2 >= 0 && a.x + a.width / 2 <= 150)
        assert(a.y - a.height / 2 >= 0 && a.y + a.height / 2 <= 100)
        for (const edge of [a.x - a.width / 2, a.x + a.width / 2, a.y - a.height / 2, a.y + a.height / 2]) assert(Number.isInteger(edge))
        for (const b of all.slice(i + 1)) assert(!(Math.abs(a.x - b.x) < (a.width + b.width) / 2 - 0.0001 && Math.abs(a.y - b.y) < (a.height + b.height) / 2 - 0.0001), 'Initial blocks overlap')
      }
      const simulation = new Simulation(setup)
      try {
        for (let tick = 0; tick < 600; tick++) simulation.step()
        assert.equal(simulation.remaining, setup.level.blocks.length, mode + ' collapsed before any shot')
        for (const object of simulation.views().filter(o => o.kind === 'block')) assert(Math.abs(object.angle) < 0.15, mode + ' tilted before input')
        assert(simulation.obstructed(setup.level.blocks[0], 2))
        const shot = { tick: simulation.tick, radius: 4, massIndex: 2, start: { x: 15.1234, y: 10 }, release: { x: 0, y: 10 } }
        assert(simulation.launch(shot))
        for (let tick = 0; tick < 300; tick++) simulation.step()
        const expected = simulation.signature()
        assert.equal(expected.cost, 9)
        assert.deepEqual(await replay(setup, [shot], simulation.tick), expected)
        const player = new Playback(setup, [shot], simulation.tick)
        try {
          while (!player.finished) player.step()
          assert.deepEqual(player.simulation.signature(), expected)
          assert.equal(player.exitDue(1000), false)
          assert.equal(player.exitDue(2999), false)
          assert.equal(player.exitDue(3000), true)
        } finally { player.free() }
      } finally { simulation.free() }
    }
  })
  test('valid launch inputs can clear the entire level and reproduce its exact final state', async () => {
    await initializePhysics()
    const simulation = new Simulation(createSetup())
    const shots: Shot[] = []
    let seed = 84653
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32 }
    try {
      // This is a repeatable completion fixture, not an optimal-cost solution.
      for (let i = 0; i < 40 && simulation.remaining; i++) {
        const targets = simulation.views().filter(o => o.kind === 'block')
        const target = targets[Math.floor(random() * targets.length)]
        for (let attempt = 0; attempt < 16; attempt++) {
          const radius = i < 15 ? 8 : 2
          const side = attempt % 2 ? 1 : -1
          const start = precise({ x: target.x + side * (target.width / 2 + radius + 2 + attempt), y: Math.max(radius, Math.min(100 - radius, target.y - attempt * 0.5)) })
          const dx = target.x - start.x
          const dy = target.y - start.y
          const length = Math.sqrt(dx * dx + dy * dy) || 1
          const shot = { tick: simulation.tick, radius, massIndex: 6, ...completionShot, start, release: precise({ x: start.x - dx / length * 50, y: start.y - dy / length * 50 }) }
          if (simulation.launch(shot)) { shots.push(shot); break }
        }
        for (let tick = 0; tick < 180 && simulation.remaining; tick++) simulation.step()
      }
      assert.equal(simulation.remaining, 0)
      assert.equal(points('normal', simulation.totalCost), 0)
      assert.deepEqual(await replay(createSetup(), shots, simulation.tick), simulation.signature())
    } finally { simulation.free() }
  })
}

export function testLevelRecords(metadata: GameMetadata & { scoringVersion: number }, createSetup: (mode?: Difficulty) => Setup, points: (mode: Difficulty, cost: number) => number, records: ReturnType<typeof createEliminateRecords>) {
  const makeRecord = (id = 'eliminate-level-fixture-123', mode: Difficulty = 'normal', radius = 4): GameRecord => ({
    runId: id, gameId: metadata.id, difficultyId: mode, scoringVersion: metadata.scoringVersion, completedAt: '2026-10-15T00:00:15.000Z', score: points(mode, [1, 2, 3, 5, 8, 12, 20][radius - 2] * 3),
    details: { engineVersion: ENGINE_VERSION, physicsRevision: PHYSICS_REVISION, setup: createSetup(mode), shots: [{ tick: 10, radius, massIndex: 2, start: { x: 15.1234, y: 10 }, release: { x: 0, y: 10 } }], tick: 900, cost: [1, 2, 3, 5, 8, 12, 20][radius - 2] * 3, cleared: createSetup(mode).level.blocks.length, status: 'cleared', startedAt: '2026-10-15T00:00:00.000Z', finishedAt: '2026-10-15T00:00:15.000Z', verification: 'unverified' },
  })
  test('game records preserve replay inputs and reject altered points, cost, incomplete clears and foreign identities', () => {
    const record = makeRecord()
    assert(records.validateRecord(record))
    assert(records.currentRecord(record))
    const reordered = structuredClone(record)
    const captured = reordered.details.setup
    reordered.details.setup = { level: captured.level, settings: captured.settings }
    assert(records.currentRecord(reordered))
    assert(records.replayMatches(record, { tick: 900, cost: 9, cleared: record.details.cleared }))
    assert(!records.replayMatches(record, { tick: 899, cost: 9, cleared: record.details.cleared }))
    for (const modify of [
      (r: GameRecord) => { r.gameId = 'physics-eliminate-basic' },
      (r: GameRecord) => { r.score++ },
      (r: GameRecord) => { r.details.cost = 0 },
      (r: GameRecord) => { r.details.cleared-- },
      (r: GameRecord) => { r.details.shots[0].tick = 901 },
      (r: GameRecord) => { r.details.shots[0].massIndex = 7 },
    ]) {
      const changed = structuredClone(record)
      modify(changed)
      assert(!records.validateRecord(changed))
    }
    const old = structuredClone(record)
    old.details.setup.level.id += '-old'
    assert(records.validateRecord(old))
    assert(!records.currentRecord(old))
    const oldMass = structuredClone(record)
    delete oldMass.details.setup.settings.massMultipliers
    assert(records.validateRecord(oldMass))
    assert(!records.currentRecord(oldMass))
  })
  test('Top 10 and draft retention are per game/difficulty, preserve malformed storage and report failed writes', () => {
    const data = new Map<string, string>()
    const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value) } }
    assert.equal(records.ARCHIVE_KEY, `piemanolympics:prototype:${metadata.id}:attempts:v1`)
    data.set('piemanolympics:prototype:physics-eliminate-basic:attempts:v1', 'preserve Basic')
    for (const mode of ['normal', 'hard', 'pieman'] as const) {
      for (let i = 0; i < 14; i++) assert(records.saveAttempt(makeRecord(mode + '-run-fixture-' + i, mode, i % 7 + 2), storage))
    }
    const archive = records.loadArchive(storage)
    assert.equal(archive.records.length, 30)
    assert.equal(archive.records.filter(r => r.difficultyId === 'normal').length, 10)
    assert.equal(data.get('piemanolympics:prototype:physics-eliminate-basic:attempts:v1'), 'preserve Basic')
    const draft = makeRecord('temporary-draft-fixture')
    draft.details.status = 'running'
    draft.details.finishedAt = null
    draft.details.cleared = 0
    assert(records.saveAttempt(draft, storage))
    assert.deepEqual(records.loadArchive(storage).draft, draft)
    draft.details.status = 'abandoned'
    draft.details.finishedAt = draft.completedAt
    assert(records.saveAttempt(draft, storage))
    assert.equal(records.loadArchive(storage).draft, null)
    assert.equal(records.loadArchive(storage).records.length, 30)
    assert(!records.saveAttempt(makeRecord(), { getItem: () => null, setItem: () => { throw Error('Full') } }))
    data.set(records.ARCHIVE_KEY, '{broken')
    assert.equal(records.loadArchive(storage).available, false)
    assert(!records.saveAttempt(makeRecord(), storage))
    assert.equal(data.get(records.ARCHIVE_KEY), '{broken')
  })
}
