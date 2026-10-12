import assert from 'node:assert/strict'
import test from 'node:test'
import { initialState, makeBoard, transition } from './logic.ts'
import type { State } from './logic.ts'
import { recordRules, result, validateRecord } from './records.ts'
import { checkStorage } from '../shared/recordChecks.test.ts'

test('Grid validators replay the final board and require an approved terminal reason', () => {
  let state = transition(transition(initialState, { type: 'start', now: 0 }), { type: 'tick', now: 3000 })
  const wrong = Array.from({ length: 16 }, (_, i) => i).filter(i => !state.targets.includes(i)).slice(0, 3)
  wrong.forEach((cell, i) => { state = transition(state, { type: 'input', now: 3100 + i, cell, board: 0 }) })
  state = transition(state, { type: 'continue', now: 3200 })
  const valid = { ...result(state), runId: 'grid-completed', completedAt: '2026-10-12T00:00:00.000Z' }
  assert.equal(validateRecord(valid), true)
  checkStorage(valid, recordRules)
  assert.equal(validateRecord({ ...valid, details: { ...valid.details, inputs: wrong.slice(1) } }), false)
  assert.equal(validateRecord({ ...valid, details: { ...valid.details, cleared: 33 } }), false)
  let win: State = { ...initialState, ...makeBoard(36, 'normal'), phase: 'active', stage: 'recall', cleared: 31 }
  win.targets.forEach((cell, i) => { win = transition(win, { type: 'input', now: i, cell, board: 31 }) })
  win = transition(win, { type: 'tick', now: 2000 })
  win = transition(win, { type: 'continue', now: 2001 })
  const complete = { ...valid, ...result(win) }
  assert.equal(complete.score, 96)
  assert.equal(validateRecord(complete), true)
})
