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

test('Counting accepts exact deadlines from fractional browser clocks while retaining raw milliseconds', () => {
  const start = 11 / 133
  let state = transition(initialState, { type: 'start', now: start, random: () => 0 })
  state = transition(state, { type: 'answer', now: start + 3000.01, value: state.correct })
  state = transition(state, { type: 'tick', now: start + 8000.23, random: () => 0 })
  state = transition(state, { type: 'tick', now: start + 16000.24 })
  const record = { ...result(state), runId: 'counting-fractional', completedAt: '2026-10-13T00:00:00.000Z' }
  assert.equal(validateRecord(record), true)
  assert.equal(validateRecord({ ...record, details: { ...record.details, elapsedMs: record.details.elapsedMs + 1 } }), false)
})

test('Normal version 3 narrows jitter without rejecting historical wider boards', () => {
  const old = { runId: 'counting-jitter-old', gameId: 'focus-counting', difficultyId: 'normal', scoringVersion: 2, score: 0,
    completedAt: '2026-10-13T00:00:00.000Z', details: { cleared: 0, colors: [...Array(13).fill('sky-blue'), ...Array(3).fill('white')], asked: 'sky-blue', attempted: '', reason: 'timeout', elapsedMs: 8000, automaticRounds: 0, delayMs: 0 } }
  assert.equal(validateRecord(old), true)
  assert.equal(validateRecord({ ...old, scoringVersion: 3 }), false)
})

test('Counting preserves version-1 correct-answer timeouts and validates delayed automatic wins in version 2', () => {
  let state = transition(initialState, { type: 'start', now: 0, random: () => 0 })
  state = transition(state, { type: 'answer', now: 3000, value: state.correct })
  state = transition(state, { type: 'tick', now: 99000, random: () => 0 })
  state = transition(state, { type: 'tick', now: 107000 })
  const current = { ...result(state), runId: 'counting-deadline-1', completedAt: '2026-10-12T00:00:00.000Z' }
  assert.equal(current.details.automaticRounds, 1)
  assert.equal(current.details.delayMs, 91000)
  assert.equal(validateRecord(current), true)
  assert.deepEqual(validateSubmission(current).details, current.details)
  assert.equal(validateRecord({ ...current, details: { ...current.details, automaticRounds: 0 } }), false)
  assert.equal(validateRecord({ ...current, details: { ...current.details, delayMs: 0 } }), false)
  const { automaticRounds, delayMs, ...details } = current.details
  assert.equal(automaticRounds, 1)
  assert.equal(delayMs, 91000)
  const historical = { ...current, scoringVersion: 1, score: 0, details: { ...details, cleared: 0, elapsedMs: 8000, attempted: state.correct } }
  assert.equal(validateRecord(historical), true)
  assert.equal(validateSubmission(historical).scoringVersion, 1)
  assert.equal(validateRecord({ ...historical, scoringVersion: 2, details: { ...historical.details, automaticRounds: 0, delayMs: 0 } }), false)
})
