import assert from 'node:assert/strict'
import test from 'node:test'
import { initialState, makeCard, transition } from './logic.ts'
import { recordRules, result, validateRecord } from './records.ts'
import { behavioralFlags } from '../../../data/antiCheatFlags.ts'
import { saveGameRecord, loadGameRecords } from '../../../data/gameRecords.ts'

const envelope = { runId: 'flexibility-fixture-1234', completedAt: '2026-10-14T00:00:00.000Z', antiCheatVersion: 1 as const }
const record = (responseMs = 200, locations = 5) => {
  const attempts = Array.from({ length: 34 }, (_, i) => ({ card: makeCard('normal', () => 0), answer: true, atMs: (i + 1) * responseMs, responseMs, position: [i % locations, 0] as [number, number] }))
  return { ...envelope, ...result({ ...initialState, phase: 'final', elapsedMs: 20000, attempts }) }
}
test('only complete consistent original-version runs validate, including zero-input runs', () => {
  assert(validateRecord(record()))
  assert(validateRecord({ ...envelope, ...result(transition(transition(initialState, { type: 'start', now: 0 }), { type: 'tick', now: 20000 })) }))
  for (const change of [{ scoringVersion: 2 }, { score: 50 }, { details: null }]) assert(!validateRecord({ ...record(), ...change }))
  const r = record()
  r.details.attempts[1].answer = false
  assert.equal(validateRecord(r), false)
  r.details.attempts[2].atMs = 1500
  assert.equal(validateRecord(r), false)
})
test('anti-cheat gates at 20 points, requires more than four positions, and uses strict rolling ten-card averages', () => {
  assert.deepEqual(behavioralFlags({ ...record(100, 1), score: 19.9 }), [])
  assert(behavioralFlags({ ...record(200, 4), score: 20 }).includes('likely-cheated'))
  assert.deepEqual(behavioralFlags(record(150, 5)), [])
  assert.deepEqual(behavioralFlags(record(120, 5)), ['suspicious'])
  assert.deepEqual(behavioralFlags(record(119.9, 5)), ['likely-cheated', 'suspicious'])
  const r = record(200)
  r.details.attempts.slice(-10).forEach(a => { a.responseMs = 100 })
  assert(behavioralFlags(r).includes('likely-cheated'))
})
test('storage failures preserve malformed data and ties rank by UTC then run ID', () => {
  const r = record()
  assert.equal(saveGameRecord(r, recordRules, { getItem: () => null, setItem: () => { throw Error('quota') } }), 'failed')
  let writes = 0
  const storage = { getItem: () => '{malformed', setItem: () => { writes++ } }
  assert(!loadGameRecords(recordRules, storage).available)
  assert.equal(saveGameRecord(r, recordRules, storage), 'failed')
  assert.equal(writes, 0)
  assert(recordRules.compare({ ...r, runId: 'a' }, { ...r, runId: 'b' }) < 0)
})
