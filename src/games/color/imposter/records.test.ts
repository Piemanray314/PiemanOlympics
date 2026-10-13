import assert from 'node:assert/strict'
import test from 'node:test'
import { difference, imposterColor, initialState, score, transition } from './logic.ts'
import { result, validateRecord } from './records.ts'
import { scoreFlags } from '../../../data/runFlags.ts'

const envelope = { runId: 'color-imposter-record', completedAt: '2026-10-13T00:00:00.000Z' }
test('complete timed runs validate, including timeout during an error reveal', () => {
  let state = transition(initialState(), { type: 'start', now: 0 }, () => 0)
  state = transition(state, { type: 'input', cell: state.board!.targets[0].cell, board: 1, now: 100 }, () => 0)
  const wrong = state.board!.targets[0].cell === 0 ? 1 : 0
  state = transition(state, { type: 'input', cell: wrong, board: state.board!.number, now: 29999 })
  state = transition(state, { type: 'tick', now: 40000 })
  const record = { ...result(state), ...envelope }
  assert(validateRecord(record))
  assert(!validateRecord({ ...record, score: 999 }))
  assert(!validateRecord({ ...record, details: { ...record.details, elapsedMs: 29999 } }))
  assert(!validateRecord({ ...record, details: { ...record.details, board: { ...record.details.board, base: [256, 0, 0] } } }))
})
test('informational flags are inclusive at every approved difficulty threshold', () => {
  for (const [mode, suspicious, cheated] of [['normal', 60, 65], ['hard', 95, 100], ['pieman', 110, 120]] as const) {
    const base = { gameId: 'color-imposter', difficultyId: mode }
    assert.deepEqual(scoreFlags({ ...base, score: suspicious - 0.1 }), [])
    assert.deepEqual(scoreFlags({ ...base, score: suspicious }), ['suspicious'])
    assert.deepEqual(scoreFlags({ ...base, score: cheated }), ['likely-cheated', 'suspicious'])
  }
})

test('historical scoring survives while partial Pieman identifications earn points in version two', () => {
  let state = transition(initialState('pieman'), { type: 'start', now: 0 }, () => 0.99)
  state = transition(state, { type: 'input', cell: state.board!.targets[0].cell, board: 1, now: 1 })
  state = transition(state, { type: 'tick', now: 30000 })
  const current = { ...result(state), ...envelope }
  assert.equal(current.score, 1)
  assert(validateRecord(current))
  const old = { ...current, scoringVersion: 1, score: 0 }
  delete old.details.identified
  assert(validateRecord(old))
  const impossible = { ...current, details: { ...current.details, identified: 100 } }
  assert(!validateRecord(impossible))
})

test('version one Normal and Hard boards retain their original RGB differences', () => {
  for (const mode of ['normal', 'hard'] as const) {
    let state = transition(initialState(mode), { type: 'start', now: 0 }, () => 0.5)
    state = transition(state, { type: 'tick', now: 30000 })
    const current = { ...result(state), ...envelope }
    const old = structuredClone(current)
    old.scoringVersion = 1
    delete old.details.identified
    old.details.board.targets[0].rgb = imposterColor(old.details.board.base, difference(mode, 0, 1), () => 0.5)
    assert(validateRecord(old))
    assert(!validateRecord({ ...old, scoringVersion: 2 }))
  }
  assert.equal(score(1, 'pieman', 4), 7)
  assert.equal(score(25, 'pieman', 100), 107.5)
  assert.equal(score(25, 'pieman', 100, 1), 100)
})
