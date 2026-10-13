import assert from 'node:assert/strict'
import test from 'node:test'
import { initialState, transition } from './logic.ts'
import { recordRules, result, validateRecord } from './records.ts'
import { checkStorage } from '../shared/recordChecks.test.ts'

test('Numbers validates completed failure/timeout records and preserves digit strings and failed saves', () => {
  const failed = transition(transition(initialState, { type: 'start', now: 0, random: () => 0 }), { type: 'confirm', now: 3000 })
  const valid = { ...result(failed), runId: 'numbers-completed', completedAt: '2026-10-12T00:00:00.000Z' }
  assert.equal(validateRecord(valid), true)
  checkStorage(valid, recordRules)
  assert.equal(validateRecord({ ...valid, details: { ...valid.details, reason: 'wrong', attempted: valid.details.correct } }), false)
  assert.equal(validateRecord({ ...valid, details: { ...valid.details, attempted: '1e4' } }), false)
  assert.equal(validateRecord({ ...valid, details: { ...valid.details, completedRounds: 1 } }), false)
  assert.equal(validateRecord({ ...valid, details: { ...valid.details, reason: 'unfinished' } }), false)
  const timeout = transition(transition(initialState, { type: 'start', now: 0 }), { type: 'tick', now: 13000 })
  assert.equal(validateRecord({ ...valid, ...result(timeout) }), true)
})

test('Numbers preserves raw fractional browser timestamps at automatic-win timing boundaries', () => {
  for (const start of [11 / 133, 14783.934999, 0.1]) {
    let state = transition(initialState, { type: 'start', now: start, random: () => 0 })
    state = transition(state, { type: 'answer', now: start + 3000.01, value: '1' })
    state = transition(state, { type: 'tick', now: start + 13000.23, random: () => 0 })
    state = transition(state, { type: 'tick', now: start + 26500.24 })
    const record = { ...result(state), runId: 'numbers-fractional', completedAt: '2026-10-13T00:00:00.000Z' }
    assert.equal(state.phase, 'final')
    assert.equal(validateRecord(record), true)
    assert.equal(validateRecord({ ...record, details: { ...record.details, elapsedMs: record.details.elapsedMs + 1 } }), false)
  }
})

test('Numbers retains original lengths and exposure validation independently of version 2', () => {
  const record = { runId: 'historical-numbers', gameId: 'memory-numbers', difficultyId: 'pieman', scoringVersion: 1,
    completedAt: '2026-10-12T00:00:00.000Z', score: 6, details: { completedRounds: 1, attempted: '', correct: '123456', reason: 'wrong', elapsedMs: 13000 } }
  assert.equal(validateRecord(record), true)
  assert.equal(validateRecord({ ...record, scoringVersion: 2 }), false)
  assert.equal(validateRecord({ ...record, scoringVersion: 2, details: { ...record.details, correct: '12345', elapsedMs: 14000 } }), true)
})

test('Numbers validates automatic wins, raw delayed time and historical correct-answer timeouts', () => {
  let state = transition(initialState, { type: 'start', now: 0, random: () => 0 })
  state = transition(state, { type: 'answer', now: 12999, value: '1' })
  state = transition(state, { type: 'tick', now: 100000, random: () => 0 })
  state = transition(state, { type: 'tick', now: 113500 })
  const record = { ...result(state), runId: 'numbers-automatic', completedAt: '2026-10-13T00:00:00.000Z' }
  assert.equal(validateRecord(record), true)
  assert.equal(record.details.delayMs, 87000)
  assert.equal(record.details.automaticRounds, 1)
  assert.equal(validateRecord({ ...record, details: { ...record.details, delayMs: 0 } }), false)
  assert.equal(validateRecord({ ...record, details: { ...record.details, automaticRounds: 2 } }), false)
  const old = { ...record, scoringVersion: 2, score: 0, details: { completedRounds: 0, correct: '1', attempted: '1', reason: 'timeout', elapsedMs: 13000 } }
  assert.equal(validateRecord(old), true)
  assert.equal(validateRecord({ ...old, scoringVersion: 3, details: { ...old.details, automaticRounds: 0, delayMs: 0 } }), false)
})
