import assert from 'node:assert/strict'
import test from 'node:test'
import { initialState, minimumElapsedMs, transition } from './logic.ts'
import { result, validateRecord } from './records.ts'
import { validateSubmission } from '../../../../worker/games.ts'

test('Cups validates failed selections and complete shuffle schedules in every difficulty', () => {
  for (const difficulty of ['normal', 'hard', 'pieman'] as const) {
    let state = transition({ ...initialState, difficulty }, { type: 'start', now: 0 })
    state = transition(state, { type: 'tick', now: 100000 })
    const target = state.asked === 'gray' ? state.gray : state.red!
    state = transition(state, { type: 'input', id: target === 0 ? 1 : 0, round: 0, now: 100001 })
    state = transition(state, { type: 'tick', now: 101251 })
    const valid = { ...result(state), runId: 'cups-completed-001', completedAt: '2026-10-12T00:00:00.000Z' }
    assert.equal(validateRecord(valid), true)
    assert.equal(validateSubmission(valid).gameId, valid.gameId)
    assert.equal(validateRecord({ ...valid, details: { ...valid.details, selected: target } }), false)
    assert.equal(validateRecord({ ...valid, details: { ...valid.details, swaps: [] } }), false)
    assert.equal(validateRecord({ ...valid, details: { ...valid.details, elapsedMs: 1 } }), false)
  }
})

test('Cups keeps original timing records valid while version 2 includes the scaled reveal wait', () => {
  const historical = { runId: 'cups-original-run1', gameId: 'focus-cups', difficultyId: 'normal', scoringVersion: 1, score: 0,
    completedAt: '2026-10-12T00:00:00.000Z', details: { wins: 0, swaps: Array.from({ length: 3 }, () => ({ a: 0, b: 1, up: true })), gray: 1, red: null, asked: 'gray', selected: 0, elapsedMs: 3150 } }
  assert.equal(minimumElapsedMs(0, 'normal', 1), 3150)
  assert.equal(minimumElapsedMs(0, 'normal', 2), 4150)
  assert.equal(minimumElapsedMs(0, 'normal', 3), 4650)
  assert.equal(validateRecord(historical), true)
  assert.equal(validateSubmission(historical).scoringVersion, 1)
  assert.equal(validateRecord({ ...historical, scoringVersion: 2 }), false)
  assert.equal(validateRecord({ ...historical, scoringVersion: 2, details: { ...historical.details, elapsedMs: 4150 } }), true)
  assert.equal(validateRecord({ ...historical, scoringVersion: 3, details: { ...historical.details, elapsedMs: 4150 } }), false)
  assert.equal(validateRecord({ ...historical, scoringVersion: 3, details: { ...historical.details, elapsedMs: 4650 } }), true)
})
