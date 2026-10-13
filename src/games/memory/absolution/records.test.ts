import assert from 'node:assert/strict'
import test from 'node:test'
import { initialState, score, transition } from './logic.ts'
import { recordRules, result, validateRecord } from './records.ts'
import { checkStorage } from '../shared/recordChecks.test.ts'
import { difficulties } from '../shared/run.ts'

test('Absolution requires every distinct tile removed and consistent mistakes/preview history, including original raw milliseconds', () => {
  for (const difficulty of difficulties) {
    let state = transition({ ...initialState, difficulty }, { type: 'start', now: 0 })
    state = transition(state, { type: 'recall', now: 10234.56789, random: () => 0 })
    state = transition(state, { type: 'input', now: 11000, cell: 1, target: 0 })
    for (let i = 0; i < state.tiles.length; i++) state = transition(state, { type: 'input', now: 12000 + i, cell: i, target: i, random: () => 0 })
    const valid = { ...result(state), runId: 'absolution-completed', completedAt: '2026-10-12T00:00:00.000Z' }
    assert.equal(validateRecord(valid), true)
    const original = { ...valid, scoringVersion: 1, score: score(state.elapsedMs, state.mistakes, difficulty, 1) }
    const previous = { ...valid, scoringVersion: 2, score: score(state.elapsedMs, state.mistakes, difficulty, 2) }
    assert.equal(validateRecord(previous), true)
    assert.equal(validateRecord(original), true)
    assert.equal(validateRecord({ ...original, scoringVersion: 2 }), false)
    checkStorage(valid, recordRules)
    assert.equal(validateRecord({ ...valid, details: { ...valid.details, mistakes: 0 } }), false)
    assert.equal(validateRecord({ ...valid, details: { ...valid.details, attempts: valid.details.attempts.slice(1) } }), false)
    assert.equal(validateRecord({ ...valid, details: { ...valid.details, tiles: Array(state.tiles.length).fill(state.tiles[0]) } }), false)
  }
})
