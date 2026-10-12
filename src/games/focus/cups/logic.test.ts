import assert from 'node:assert/strict'
import test from 'node:test'
import { CUP_DIAMETER, initialState, score, settings, swapLength, swapPosition, transition } from './logic.ts'
import { scoreFlags } from '../../../data/runFlags.ts'

test('Cups increases shuffles/cups at approved thresholds and softcaps without ending', () => {
  assert.deepEqual([1, 4, 5, 11, 12].map(r => [settings(r, 'normal').cups, settings(r, 'normal').shuffles]), [[3, 3], [4, 6], [4, 8], [5, 20], [5, 23]])
  assert.equal(settings(6, 'hard').cups, 5)
  assert.equal(settings(7, 'hard').cups, 6)
  assert.equal(settings(13, 'hard').cups, 7)
  assert.ok(Math.abs(settings(2, 'normal').adjacentMs - 500 / 1.1) < 1e-9)
  assert.equal(settings(2, 'normal').restMs, 180)
  for (const mode of ['normal', 'hard', 'pieman'] as const) {
    const cap = mode === 'normal' ? 25 : 20
    const step = mode === 'normal' ? 0.2 : mode === 'hard' ? 0.4 : 0.6
    assert.equal(score(cap + 1, mode), score(cap, mode) + step)
    const flags = (wins: number) => scoreFlags({ gameId: 'focus-cups', difficultyId: mode, score: score(wins, mode) })
    assert.deepEqual(flags(cap + 9), [])
    assert.deepEqual(flags(cap + 10), ['suspicious'])
    assert.deepEqual(flags(cap + 19), ['suspicious'])
    assert.deepEqual(flags(cap + 20), ['likely-cheated', 'suspicious'])
  }
})
test('Cups detours move at constant speed, and only adjacent swaps stay on the row', () => {
  assert.deepEqual(swapPosition(0, 1, true, 0.5), { x: 0.5, y: 0 })
  const length = swapLength({ a: 0, b: 3, up: true })
  assert.equal(length, 3 + 2 * CUP_DIAMETER)
  const p = swapPosition(0, 3, true, CUP_DIAMETER / length)
  assert.deepEqual(p, { x: 0, y: -CUP_DIAMETER })
  assert.deepEqual(swapPosition(0, 3, true, 0.5), { x: 1.5, y: -CUP_DIAMETER })
  assert.ok(Math.abs(swapPosition(0, 3, true, 1).y) < 1e-12)
})
test('Cups tracks distinct marbles, ignores early/repeated input and concludes only after reveal', () => {
  let state = transition({ ...initialState, difficulty: 'pieman' }, { type: 'start', now: 0, random: () => 0.2 })
  assert.notEqual(state.gray, state.red)
  assert.equal(transition(state, { type: 'input', now: 500, id: 0, round: 0 }).stage, 'fade-in')
  state = transition(state, { type: 'tick', now: 100000 })
  assert.equal(state.stage, 'choose')
  const wrong = (state.asked === 'gray' ? state.gray : state.red!) === 0 ? 1 : 0
  state = transition(state, { type: 'input', now: 100001, id: wrong, round: 0 })
  assert.equal(state.stage, 'fade-out')
  assert.equal(transition(state, { type: 'input', now: 100002, id: state.gray, round: 0 }).won, false)
  state = transition(state, { type: 'tick', now: 100251 })
  assert.equal(state.phase, 'final')
  assert.equal(transition(state, { type: 'menu' }).swaps.length, 0)
})
