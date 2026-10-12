import assert from 'node:assert/strict'
import test from 'node:test'
import { initialState, transition } from './logic.ts'
import { result, validateRecord } from './records.ts'
import { validateSubmission } from '../../../../worker/games.ts'

test('Cups validates failed selections and complete shuffle schedules in every difficulty', () => {
  for (const difficulty of ['normal', 'hard', 'pieman'] as const) {
    let state = transition({ ...initialState, difficulty }, { type: 'start', now: 0 })
    state = transition(state, { type: 'tick', now: 100000 })
    const target = state.asked === 'gray' ? state.gray : state.red!
    state = transition(state, { type: 'input', id: target === 0 ? 1 : 0, round: 0, now: 100001 })
    state = transition(state, { type: 'tick', now: 100251 })
    const valid = { ...result(state), runId: 'cups-completed-001', completedAt: '2026-10-12T00:00:00.000Z' }
    assert.equal(validateRecord(valid), true)
    assert.equal(validateSubmission(valid).gameId, valid.gameId)
    assert.equal(validateRecord({ ...valid, details: { ...valid.details, selected: target } }), false)
    assert.equal(validateRecord({ ...valid, details: { ...valid.details, swaps: [] } }), false)
    assert.equal(validateRecord({ ...valid, details: { ...valid.details, elapsedMs: 1 } }), false)
  }
})
