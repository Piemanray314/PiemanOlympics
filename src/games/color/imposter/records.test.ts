import assert from 'node:assert/strict'
import test from 'node:test'
import { initialState, transition } from './logic.ts'
import { result, validateRecord } from './records.ts'
import { scoreFlags } from '../../../data/runFlags.ts'

const envelope = { runId: 'color-imposter-record', completedAt: '2026-10-13T00:00:00.000Z' }
test('complete timed runs validate, including timeout during an error reveal', () => {
  let state = transition(initialState(), { type: 'start', now: 0 }, () => 0)
  state = transition(state, { type: 'input', cell: state.board!.targets[0].cell, board: 1, now: 100 }, () => 0)
  const wrong = state.board!.targets[0].cell === 0 ? 1 : 0
  state = transition(state, { type: 'input', cell: wrong, board: state.board!.number, now: 29999 })
  state = transition(state, { type: 'tick', now: 40000 })
  const record = { ...result(state), ...envelope }
  assert(validateRecord(record))
  assert(!validateRecord({ ...record, score: 999 }))
  assert(!validateRecord({ ...record, details: { ...record.details, elapsedMs: 29999 } }))
  assert(!validateRecord({ ...record, details: { ...record.details, board: { ...record.details.board, base: [256, 0, 0] } } }))
})
test('informational flags are inclusive at every approved difficulty threshold', () => {
  for (const [mode, suspicious, cheated] of [['normal', 60, 65], ['hard', 95, 100], ['pieman', 110, 120]] as const) {
    const base = { gameId: 'color-imposter', difficultyId: mode }
    assert.deepEqual(scoreFlags({ ...base, score: suspicious - 0.1 }), [])
    assert.deepEqual(scoreFlags({ ...base, score: suspicious }), ['suspicious'])
    assert.deepEqual(scoreFlags({ ...base, score: cheated }), ['likely-cheated', 'suspicious'])
  }
})
