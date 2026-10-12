import assert from 'node:assert/strict'
import test from 'node:test'
import { initialState, transition } from './logic.ts'
import { result, validateRecord } from './records.ts'
import { validateSubmission } from '../../../../worker/games.ts'

test('Counting validates timeouts, wrong counts, saturated completion and raw colors', () => {
  for (const difficulty of ['normal', 'hard', 'pieman'] as const) {
    let state = transition({ ...initialState, difficulty }, { type: 'start', now: 0 })
    state = transition(state, { type: 'tick', now: 8000 })
    const valid = { ...result(state), runId: 'counting-completed-1', completedAt: '2026-10-12T00:00:00.000Z' }
    assert.equal(validateRecord(valid), true)
    assert.equal(validateSubmission(valid).gameId, valid.gameId)
    assert.equal(validateRecord({ ...valid, details: { ...valid.details, elapsedMs: 7999 } }), false)
    assert.equal(validateRecord({ ...valid, details: { ...valid.details, colors: [] } }), false)
    assert.equal(validateRecord({ ...valid, details: { ...valid.details, reason: 'saturated' } }), false)
    assert.equal(validateRecord({ ...valid, details: { ...valid.details, reason: 'wrong', attempted: state.correct } }), false)
  }
})
