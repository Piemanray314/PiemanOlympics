import assert from 'node:assert/strict'
import test from 'node:test'
import { initialState, transition } from './logic.ts'
import { result, validateRecord } from './records.ts'
import { validateSubmission } from '../../../../worker/games.ts'

test('Jumble validates terminal boards, minimum exposure, distinct destinations and canonical raw fields', () => {
  let state = transition(initialState, { type: 'start', now: 0 })
  state = transition(state, { type: 'input', now: 3500, id: 1, round: 0 })
  state = transition(state, { type: 'tick', now: 4500 })
  const valid = { ...result(state), runId: 'jumble-completed-1', completedAt: '2026-10-12T00:00:00.000Z' }
  assert.equal(validateRecord(valid), true)
  assert.equal(validateSubmission(valid).gameId, valid.gameId)
  assert.equal(validateRecord({ ...valid, details: { ...valid.details, elapsedMs: 4499 } }), false)
  assert.equal(validateRecord({ ...valid, details: { ...valid.details, wrong: 0 } }), false)
  assert.equal(validateRecord({ ...valid, details: { ...valid.details, selected: [0, 0] } }), false)
  assert.equal(validateRecord({ ...valid, score: 3 }), false)
})
