import assert from 'node:assert/strict'
import test from 'node:test'
import { initialState, transition } from './logic.ts'
import { recordRules, result, validateRecord } from './records.ts'
import { saveGameRecord, loadGameRecords } from '../../../data/gameRecords.ts'
import { behavioralFlags } from '../../../data/antiCheatFlags.ts'

test('version 1 records retain original small-ball and immediate-miss rules', () => {
  for (const difficultyId of ['normal', 'hard', 'pieman'] as const) {
    const record = {
      gameId: 'physics-shot-advanced', difficultyId, scoringVersion: 1,
      runId: 'historical-advanced-123', completedAt: '2026-10-14T00:00:00.000Z',
      score: difficultyId === 'normal' ? 3 : difficultyId === 'hard' ? 5 : 0,
      details: {
        area: { width: 1.5, height: 1 },
        initialBalls: [{ x: 0.6, y: 0.5 }, { x: 0.9, y: 0.53 }, { x: 1.076, y: 0.212 }, { x: 0.3, y: 0.8 }],
        shots: [{ drag: { x: -0.5, y: 0 }, atMs: 100 }, { drag: { x: 0.001, y: 0 }, atMs: 3500 }],
        wins: difficultyId === 'pieman' ? 0 : 1, lives: 3, reason: 'miss', elapsedMs: 6000,
      },
    }
    assert(validateRecord(record))
    assert(!validateRecord({ ...record, scoringVersion: 2 }))
  }
})

function fixture(difficulty: 'normal' | 'hard' | 'pieman' = 'normal') {
  const area = { width: 1.5, height: 1 }
  const initialBalls = [{ x: 0.64332, y: 0.629775 }, { x: 1.147414, y: 0.343254 }, { x: 0.943103, y: 0.427265 }, { x: 0.430412, y: 0.590468 }]
  let s = { ...transition({ ...initialState, difficulty }, { type: 'start', now: 0, area }), balls: initialBalls, initialBalls }
  s = transition(s, { type: 'shoot', now: 100, drag: { x: -0.350131, y: 0.40288 } })
  s = transition(s, { type: 'tick', now: 3000 })
  for (const now of [3500, 6500, 9500]) {
    s = transition(s, { type: 'shoot', now, drag: { x: 0.001, y: 0 } })
    s = transition(s, { type: 'tick', now: now + 2500 })
  }
  assert.equal(s.phase, 'final')
  return { ...result(s), runId: 'advanced-fixture-123456', completedAt: '2026-10-14T00:00:00.000Z', antiCheatVersion: 1 as const }
}
test('replaying original raw shots verifies each mode, positions, timing, score and terminal conditions', () => {
  for (const mode of ['normal', 'hard', 'pieman'] as const) assert(validateRecord(fixture(mode)))
  assert.equal(fixture().score, 3)
  assert.equal(fixture('hard').score, 5)
  assert.equal(fixture('pieman').score, 0)
  const mutations = [
    (r: ReturnType<typeof fixture>) => { r.score = 60 },
    (r: ReturnType<typeof fixture>) => { r.scoringVersion = 3 },
    (r: ReturnType<typeof fixture>) => { r.details.shots.pop() },
    (r: ReturnType<typeof fixture>) => { r.details.shots[1].atMs = 101 },
    (r: ReturnType<typeof fixture>) => { r.details.shots[0].atMs = -1e-8 },
    (r: ReturnType<typeof fixture>) => { r.details.initialBalls[1].x = r.details.initialBalls[0].x; r.details.initialBalls[1].y = r.details.initialBalls[0].y },
    (r: ReturnType<typeof fixture>) => { r.details.shots[0].drag.x = Infinity },
    (r: ReturnType<typeof fixture>) => { r.details.lives = 1 },
    (r: ReturnType<typeof fixture>) => { r.details.elapsedMs = 1 },
  ]
  for (const mutate of mutations) { const r = fixture(); mutate(r); assert.equal(validateRecord(r), false) }
})
test('Shot Advanced has no behavioral flags and storage failures preserve data without claiming success', () => {
  const r = fixture()
  assert.deepEqual(behavioralFlags({ ...r, telemetry: { clicks: Array(20).fill(0), center: [20, 20] } }), [])
  assert.equal(saveGameRecord(r, recordRules, { getItem: () => null, setItem: () => { throw Error('quota') } }), 'failed')
  let writes = 0
  const storage = { getItem: () => '{broken', setItem: () => { writes++ } }
  assert(!loadGameRecords(recordRules, storage).available)
  assert.equal(saveGameRecord(r, recordRules, storage), 'failed')
  assert.equal(writes, 0)
  assert(recordRules.compare({ ...r, runId: 'a' }, { ...r, runId: 'b' }) < 0)
})
