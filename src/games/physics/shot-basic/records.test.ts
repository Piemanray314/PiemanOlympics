import assert from 'node:assert/strict'
import test from 'node:test'
import { initialState, transition } from './logic.ts'
import { recordRules, result, validateRecord } from './records.ts'
import { behavioralFlags } from '../../../data/antiCheatFlags.ts'
import { saveGameRecord, loadGameRecords } from '../../../data/gameRecords.ts'

export function fixture(difficulty: 'normal' | 'hard' | 'pieman' = 'normal') {
  let s = transition({ ...initialState, difficulty }, { type: 'start', now: 0, area: { width: 1.5, height: 1 } }, () => 0.5)
  for (let i = 0; i < 8; i++) {
    s = transition(s, { type: 'shoot', drag: { x: 0.45, y: 0.25 }, now: i * 3000 + 10 })
    s = transition(s, { type: 'tick', now: i * 3000 + 2500 }, () => 0.5)
  }
  return { ...result(s), runId: 'shot-fixture-123456', completedAt: '2026-10-14T00:00:00.000Z', antiCheatVersion: 1 as const }
}
test('original raw trajectory validates in all difficulties and rejects forged/incomplete runs', () => {
  for (const mode of ['normal', 'hard', 'pieman'] as const) assert(validateRecord(fixture(mode)))
  for (const change of [{ scoringVersion: 2 }, { score: 999 }, { details: null }]) assert(!validateRecord({ ...fixture(), ...change }))
  const mutations = [
    (r: ReturnType<typeof fixture>) => { r.details.shots.pop() },
    (r: ReturnType<typeof fixture>) => { r.details.shots[0].stop.x += 0.01 },
    (r: ReturnType<typeof fixture>) => { r.details.shots[1].start.x += 0.01 },
    (r: ReturnType<typeof fixture>) => { r.details.shots[0].walls = [] },
    (r: ReturnType<typeof fixture>) => { r.details.shots[0].flightMs = NaN },
    (r: ReturnType<typeof fixture>) => { r.details.elapsedMs = 1 },
    (r: ReturnType<typeof fixture>) => { r.details.shots[0].goal.x = 0 },
  ]
  for (const mutate of mutations) { const r = fixture(); mutate(r); assert(!validateRecord(r)) }
})
test('Shot has no game-specific cheat flags and failed/malformed storage does not claim success', () => {
  const r = fixture()
  assert.deepEqual(behavioralFlags({ ...r, telemetry: { clicks: Array(20).fill(0), center: [20, 20] } }), [])
  assert.equal(saveGameRecord(r, recordRules, { getItem: () => null, setItem: () => { throw Error('quota') } }), 'failed')
  let writes = 0
  const storage = { getItem: () => 'bad', setItem: () => { writes++ } }
  assert(!loadGameRecords(recordRules, storage).available)
  assert.equal(saveGameRecord(r, recordRules, storage), 'failed')
  assert.equal(writes, 0)
  assert(recordRules.compare({ ...r, runId: 'a' }, { ...r, runId: 'b' }) < 0)
})
