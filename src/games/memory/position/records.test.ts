import assert from 'node:assert/strict'
import test from 'node:test'
import { initialState, transition } from './logic.ts'
import { recordRules, result, validateRecord } from './records.ts'
import { checkStorage } from '../shared/recordChecks.test.ts'

test('Position recomputes optimal distances from raw points and rejects incomplete, overlapping or invalid geometry', () => {
  let state = transition(initialState, { type: 'start', now: 0, area: { width: 1.5, height: 1 } })
  state = transition(state, { type: 'recall', now: 1 })
  for (const [i, point] of state.targets.entries()) state = transition(state, { type: 'input', now: 2 + i, point })
  state = transition(state, { type: 'continue', now: 10 })
  const valid = { ...result(state), runId: 'position-completed', completedAt: '2026-10-12T00:00:00.000Z' }
  assert.equal(valid.score, 50)
  assert.equal(validateRecord(valid), true)
  checkStorage(valid, recordRules)
  assert.equal(validateRecord({ ...valid, details: { ...valid.details, guesses: state.guesses.slice(1) } }), false)
  assert.equal(validateRecord({ ...valid, details: { ...valid.details, targets: Array(3).fill(state.targets[0]) } }), false)
  assert.equal(validateRecord({ ...valid, details: { ...valid.details, area: { width: 0, height: 0 } } }), false)
  assert.equal(validateRecord({ ...valid, details: { ...valid.details, guesses: [{ x: NaN, y: 0 }, ...state.guesses.slice(1)] } }), false)
})
