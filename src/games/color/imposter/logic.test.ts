import assert from 'node:assert/strict'
import test from 'node:test'
import { difference, generateBoard, imposterColor, initialState, partition, score, transition } from './logic.ts'
import type { RGB } from '../shared/colors.ts'
import { isRgb888 } from '../shared/colors.ts'

test('RGB partitions preserve exact L1 differences at every channel boundary', () => {
  const bases: RGB[] = [[0, 0, 0], [255, 255, 255], [0, 255, 0], [127, 128, 129]]
  for (let D = 1; D <= 60; D++) for (const random of [() => 0, () => 0.5, () => 1 - Number.EPSILON]) {
    const parts = partition(D, random)
    assert.equal(parts.reduce((sum, d) => sum + d, 0), D)
    assert.equal(parts.filter(d => d > 0).length, Math.min(D, 3))
    for (const base of bases) {
      const odd = imposterColor(base, D, random)
      assert(isRgb888(odd))
      assert.equal(odd.reduce((sum, c, i) => sum + Math.abs(c - base[i]), 0), D)
    }
  }
  assert.throws(() => partition(0))
})
test('difficulty milestones, softcaps and Pieman target counts match the design', () => {
  for (const [wins, expected] of [[0, 60], [40, 20], [41, 20], [42, 19], [60, 10], [64, 10], [65, 9], [105, 1], [1000, 1]]) assert.equal(difference('normal', wins), expected)
  assert.equal(difference('hard', 30), 10)
  assert.equal(difference('hard', 31), 10)
  assert.equal(difference('hard', 48), 1)
  assert.equal(difference('pieman', 19), 1)
  assert.deepEqual([score(50, 'normal'), score(51, 'normal'), score(40, 'hard'), score(41, 'hard'), score(25, 'pieman'), score(26, 'pieman')], [50, 50.1, 80, 80.2, 100, 100.4])
  assert.equal(generateBoard('pieman', 0, 1, () => 0).targets.length, 1)
  assert.equal(generateBoard('pieman', 0, 1, () => 0.99).targets.length, 4)
})
test('find every imposter, ignore repeated/stale input, freeze errors and enforce the absolute deadline', () => {
  let state = transition(initialState('pieman'), { type: 'start', now: 100 }, () => 0.99)
  const old = state.board!.number
  const targets = state.board!.targets.map(t => t.cell)
  state = transition(state, { type: 'input', cell: targets[0], board: old, now: 101 })
  assert.equal(state.cleared, 0)
  assert.equal(transition(state, { type: 'input', cell: targets[0], board: old, now: 102 }), state)
  for (const cell of targets.slice(1)) state = transition(state, { type: 'input', cell, board: old, now: 103 })
  assert.equal(state.cleared, 1)
  assert.equal(transition(state, { type: 'input', cell: 0, board: old, now: 104 }), state)
  const wrong = Array.from({ length: 64 }, (_, i) => i).find(i => !state.board!.targets.some(t => t.cell === i))!
  state = transition(state, { type: 'input', cell: wrong, board: state.board!.number, now: 105 })
  assert.equal(state.frozenUntil, 1105)
  assert.equal(transition(state, { type: 'input', cell: targets[0], board: state.board!.number, now: 200 }), state)
  state = transition(state, { type: 'tick', now: 1105 })
  assert.equal(state.cleared, 1)
  assert.equal(state.frozenUntil, null)
  state = transition(state, { type: 'input', cell: state.board!.targets[0].cell, board: state.board!.number, now: 30100 })
  assert.equal(state.phase, 'final')
  assert.equal(state.elapsedMs, 30000)
  assert.equal(state.cleared, 1)
})
