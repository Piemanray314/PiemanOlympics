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

test('Numbers retains original lengths and exposure validation independently of version 2', () => {
  const record = { runId: 'historical-numbers', gameId: 'memory-numbers', difficultyId: 'pieman', scoringVersion: 1,
    completedAt: '2026-10-12T00:00:00.000Z', score: 6, details: { completedRounds: 1, attempted: '', correct: '123456', reason: 'wrong', elapsedMs: 13000 } }
  assert.equal(validateRecord(record), true)
  assert.equal(validateRecord({ ...record, scoringVersion: 2 }), false)
  assert.equal(validateRecord({ ...record, scoringVersion: 2, details: { ...record.details, correct: '12345', elapsedMs: 14000 } }), true)
})
