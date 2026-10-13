import assert from 'node:assert/strict'
import test from 'node:test'
import { initialState, match, score, transition } from './logic.ts'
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

test('Position preserves the historical 75-radius curve while new Hard/Pieman use their own cutoffs', () => {
  let state = transition({ ...initialState, difficulty: 'hard' }, { type: 'start', now: 0, area: { width: 1, height: 1 } })
  state = transition(state, { type: 'recall', now: 1 })
  for (const [i, point] of state.targets.entries()) state = transition(state, { type: 'input', now: 2 + i, point: { ...point, x: point.x > 0.9 ? point.x - 0.01 : point.x + 0.01 } })
  state = transition(state, { type: 'continue', now: 10 })
  const valid = { ...result(state), scoringVersion: 2, runId: 'position-historical', completedAt: '2026-10-12T00:00:00.000Z' }
  const d = match(state.guesses, state.targets, state.area).reduce((sum, p) => sum + p.d, 0)
  const original = { ...valid, scoringVersion: 1, score: score(d, 'hard', 1) }
  assert.equal(validateRecord(original), true)
  assert.equal(validateRecord(valid), true)
  assert.equal(validateRecord({ ...valid, scoringVersion: 3 }), false)
  assert.equal(validateRecord({ ...original, scoringVersion: 2 }), false)
})
