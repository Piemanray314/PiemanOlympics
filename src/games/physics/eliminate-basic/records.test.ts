import assert from 'node:assert/strict'
import test from 'node:test'
import { createSetup, ENGINE_VERSION, points } from './logic.ts'
import type { Difficulty } from './logic.ts'
import { metadata } from './metadata.ts'
import { ARCHIVE_KEY, loadArchive, recordCost, recordPoints, saveAttempt, validateRecord } from './records.ts'
import type { GameRecord } from './records.ts'

const record = (id = 'eliminate-fixture-123', mode: Difficulty = 'normal'): GameRecord => ({ runId: id, gameId: 'physics-eliminate-basic', difficultyId: mode, scoringVersion: metadata.scoringVersion, score: points(mode, 9), completedAt: '2026-10-14T00:00:00.000Z',
  details: { engineVersion: ENGINE_VERSION, setup: createSetup(mode), shots: [{ tick: 10, radius: 4, massIndex: 2, start: { x: 25.1234, y: 50 }, release: { x: 15, y: 50 } }], tick: 600, cost: 9, cleared: 23, status: 'cleared', startedAt: '2026-10-14T00:00:00.000Z', finishedAt: '2026-10-14T00:00:10.000Z', verification: 'unverified' } })

test('versioned inputs preserve fractional coordinates and validate captured costs, modes and status', () => {
  for (const mode of ['normal', 'hard', 'pieman'] as const) assert(validateRecord(record(undefined, mode)))
  for (const status of ['running', 'stopped', 'abandoned', 'interrupted', 'cleared'] as const) {
    const r = record()
    r.details.status = status
    if (status === 'running') r.details.finishedAt = null
    assert(validateRecord(r))
  }
  for (const modify of [(r: GameRecord) => { r.score = 100 }, (r: GameRecord) => { r.details.shots[0].tick = 601 }, (r: GameRecord) => { r.details.engineVersion = '' }, (r: GameRecord) => { r.details.setup.level.blocks[0].density = -1 }, (r: GameRecord) => { r.details.cleared = 22 }, (r: GameRecord) => { r.details.shots[0].massIndex = 7 }, (r: GameRecord) => { delete r.details.shots[0].massIndex }, (r: GameRecord) => { r.details.shots[0].massIndex = 0 }]) {
    const r = record(); modify(r); assert(!validateRecord(r))
  }
  assert(!validateRecord(null))
})

test('mass inputs round trip with product costs while version 4 retains Fibonacci costs and baseline mass', () => {
  let raw: string | null = null
  const storage = { getItem: () => raw, setItem: (_key: string, value: string) => { raw = value } }
  const heavy = record('eliminate-heavy-ball')
  heavy.details.shots[0].massIndex = 6
  heavy.details.cost = 60
  heavy.score = 15
  assert(saveAttempt(heavy, storage))
  assert.deepEqual(loadArchive(storage).records, [heavy])
  const earlier = record('eliminate-before-mass')
  earlier.scoringVersion = 4
  delete earlier.details.cost
  earlier.details.setup.settings.costModel = 'fibonacci'
  delete earlier.details.shots[0].massIndex
  earlier.score = 5
  assert(saveAttempt(earlier, storage))
  assert.deepEqual(loadArchive(storage).records.find(r => r.scoringVersion === 4), earlier)
})

test('original square-cost archives and earlier engine/configuration snapshots stay readable', () => {
  const r = record()
  r.scoringVersion = 1
  delete r.details.cost
  r.score = 16
  r.details.engineVersion = 'earlier-engine'
  delete r.details.setup.settings.costModel
  delete r.details.shots[0].massIndex
  delete r.details.setup.settings.ballDensity
  r.details.setup.settings.gravity = 150
  r.details.setup.level.id = 'earlier-layout'
  r.details.setup.level.blocks[0].x = 60
  assert(validateRecord(r))
  const raw = JSON.stringify({ schemaVersion: 1, records: [r] })
  assert.deepEqual(loadArchive({ getItem: () => raw, setItem: () => {} }).records, [r])
})

test('previous bridge replays retain their original geometry and rank separately from the enlarged level', () => {
  const previous = record('eliminate-previous-bridge')
  previous.scoringVersion = 2
  delete previous.details.cost
  previous.score = 5
  previous.details.setup.settings.costModel = 'fibonacci'
  delete previous.details.shots[0].massIndex
  previous.details.setup.level.id = 'bridge-stack-2'
  previous.details.setup.level.blocks = [
    { x: 71, y: 72, width: 2, height: 2, material: 'green', density: 0.5 },
    { x: 79, y: 72, width: 2, height: 2, material: 'green', density: 0.5 },
    { x: 75, y: 70, width: 10, height: 2, material: 'green', density: 0.5 },
    ...Array.from({ length: 20 }, (_, i) => ({ x: 70.5 + i % 4 * 3, y: 67.5 - Math.floor(i / 4) * 3, width: 3, height: 3, material: 'green' as const, density: 0.5 })),
  ]
  let raw = JSON.stringify({ schemaVersion: 1, records: [previous] })
  const storage = { getItem: () => raw, setItem: (_key: string, value: string) => { raw = value } }
  assert(saveAttempt(record(), storage))
  const records = loadArchive(storage).records
  assert.equal(records.length, 2)
  assert.deepEqual(records.find(r => r.scoringVersion === 2), previous)
  const shortSupports = record('eliminate-short-supports', 'hard')
  shortSupports.scoringVersion = 3
  delete shortSupports.details.cost
  shortSupports.score = 5
  shortSupports.details.setup.settings.costModel = 'fibonacci'
  delete shortSupports.details.shots[0].massIndex
  shortSupports.details.setup.level.id = 'bridge-stack-3'
  shortSupports.details.setup.level.blocks = [
    { x: 67, y: 72, width: 4, height: 2, material: 'green', density: 0.5 },
    { x: 83, y: 72, width: 4, height: 2, material: 'green', density: 0.5 },
    { x: 75, y: 70, width: 20, height: 2, material: 'green', density: 0.5 },
    ...Array.from({ length: 20 }, (_, i) => ({ x: 69 + i % 4 * 4, y: 67 - Math.floor(i / 4) * 4, width: 4, height: 4, material: 'yellow' as const, density: 0.75 })),
  ]
  assert(saveAttempt(shortSupports, storage))
  assert.deepEqual(loadArchive(storage).records.find(r => r.scoringVersion === 3), shortSupports)
})

test('local Top 10 keeps lowest cleared costs per difficulty/version and replaces worse records', () => {
  let raw: string | null = null
  const storage = { getItem: () => raw, setItem: (key: string, value: string) => { assert.equal(key, ARCHIVE_KEY); raw = value } }
  for (const mode of ['normal', 'hard', 'pieman'] as const) {
    for (let i = 12; i > 0; i--) {
      const r = record('eliminate-' + mode + '-' + i, mode)
      r.details.shots = Array.from({ length: i }, () => structuredClone(r.details.shots[0]))
      r.details.cost = i * 9
      r.score = points(mode, r.details.cost)
      assert(saveAttempt(r, storage))
    }
    assert.deepEqual(loadArchive(storage).records.filter(r => r.difficultyId === mode).map(recordCost), [9, 18, 27, 36, 45, 54, 63, 72, 81, 90])
  }
  const legacy = record('eliminate-legacy')
  legacy.scoringVersion = 1
  delete legacy.details.cost
  delete legacy.details.setup.settings.costModel
  delete legacy.details.shots[0].massIndex
  legacy.score = 16
  assert(saveAttempt(legacy, storage))
  assert.equal(loadArchive(storage).records.length, 31)
  assert(saveAttempt({ ...record('eliminate-normal-1'), impure: true }, storage))
  assert.equal(loadArchive(storage).records.length, 31)
  assert(loadArchive(storage).records.find(r => r.runId === 'eliminate-normal-1')!.impure)
})

test('one recovery draft checkpoints inputs; ended non-clears never displace the Top 10', () => {
  let raw: string | null = null
  const storage = { getItem: () => raw, setItem: (_key: string, value: string) => { raw = value } }
  assert(saveAttempt(record(), storage))
  const r = record('eliminate-running')
  r.details.status = 'running'
  r.details.finishedAt = null
  r.details.cleared = 2
  assert(saveAttempt(r, storage))
  r.details.tick = 900
  assert(saveAttempt(r, storage))
  assert.equal(loadArchive(storage).records.length, 1)
  assert.equal(loadArchive(storage).draft!.details.tick, 900)
  for (const status of ['stopped', 'interrupted', 'abandoned'] as const) {
    r.details.status = status
    r.details.finishedAt = r.completedAt
    assert(saveAttempt(r, storage))
    assert.equal(loadArchive(storage).draft, null)
    assert.equal(loadArchive(storage).records.length, 1)
  }
})

test('malformed/incompatible archives and failed writes preserve previous inputs and never claim success', () => {
  for (const raw of ['{broken', JSON.stringify({ schemaVersion: 9, records: [] })]) {
    const storage = { getItem: () => raw, setItem: () => assert.fail('Must preserve existing archive') }
    assert(!loadArchive(storage).available)
    assert(!saveAttempt(record(), storage))
  }
  assert(!saveAttempt(record(), { getItem: () => null, setItem: () => { throw Error('quota') } }))
  assert(!loadArchive({ getItem: () => { throw Error('denied') }, setItem: () => {} }).available)
})

test('new points are recomputed from raw cost; prior mass replays retain their stored cost score', () => {
  const current = record()
  assert.equal(current.score, 66)
  assert.equal(recordCost(current), 9)
  assert.equal(recordPoints(current), 66)
  assert(!validateRecord({ ...current, score: -1 }))
  assert(!validateRecord({ ...current, details: { ...current.details, cost: 8 } }))
  assert(!validateRecord({ ...current, details: { ...current.details, cost: undefined } }))
  const previous = record('eliminate-version-five')
  previous.scoringVersion = 5
  previous.score = 9
  delete previous.details.cost
  assert(validateRecord(previous))
  let raw = JSON.stringify({ schemaVersion: 1, records: [previous] })
  const storage = { getItem: () => raw, setItem: (_key: string, value: string) => { raw = value } }
  assert(saveAttempt(current, storage))
  assert.deepEqual(loadArchive(storage).records.find(r => r.scoringVersion === 5), previous)
  assert.equal(recordPoints(previous), 66)
})

test('compatible original-cost and points records share ten slots while original envelopes stay unchanged', () => {
  let raw: string | null = null
  const storage = { getItem: () => raw, setItem: (_key: string, value: string) => { raw = value } }
  for (let i = 12; i > 0; i--) {
    const r = record('eliminate-mixed-' + i)
    r.details.shots = Array.from({ length: i }, () => structuredClone(r.details.shots[0]))
    r.details.cost = i * 9
    r.score = points('normal', r.details.cost)
    if (i % 2) { r.scoringVersion = 5; r.score = r.details.cost; delete r.details.cost }
    assert(saveAttempt(r, storage))
  }
  const records = loadArchive(storage).records
  assert.deepEqual(records.map(recordCost), [9, 18, 27, 36, 45, 54, 63, 72, 81, 90])
  assert.equal(records.find(r => r.runId === 'eliminate-mixed-1')!.score, 9)
})
