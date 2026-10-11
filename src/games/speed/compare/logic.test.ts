import assert from 'node:assert/strict'
import test from 'node:test'
import { createNumbers, initialState, score, transition } from './logic.ts'

test('Every mode samples unique numbers in the correct inclusive range', () => {
  for (const difficulty of ['normal', 'hard', 'pieman'] as const) for (let i = 0; i < 200; i++) {
    const numbers = createNumbers(difficulty)
    assert.equal(numbers.length, difficulty === 'normal' ? 2 : 4)
    assert.equal(new Set(numbers).size, numbers.length)
    assert.ok(numbers.every((n) => Number.isInteger(n) && n >= (difficulty === 'pieman' ? -99 : 0) && n <= (difficulty === 'normal' ? 9 : difficulty === 'hard' ? 19 : 99)))
  }
})
test('Correct and wrong choices both reroll, negative numbers compare numerically', () => {
  let state = { ...transition({ ...initialState, difficulty: 'pieman' }, { type: 'start', now: 0 }), numbers: [-99, -1, -15, -20] }
  state = transition(state, { type: 'input', zone: 1, now: 100 })
  assert.equal(state.correct, 1)
  const previous = state.numbers
  state = transition(state, { type: 'input', zone: state.numbers.indexOf(Math.min(...state.numbers)), now: 200 })
  assert.equal(state.wrong, 1)
  assert.notStrictEqual(state.numbers, previous)
})
test('15-second deadline blocks late input and catch-up finishes exactly', () => {
  let state = transition(initialState, { type: 'start', now: 100 })
  state = transition(state, { type: 'input', zone: 0, now: 15100 })
  assert.equal(state.phase, 'final')
  assert.equal(state.correct + state.wrong, 0)
  assert.equal(state.elapsedMs, 15000)
  assert.equal(transition(state, { type: 'start', now: 20000 }).elapsedMs, 0)
})
test('Score multipliers, caps before penalties, zero floor and tenth rounding', () => {
  assert.equal(score(3, 1, 'normal'), 2)
  assert.equal(score(3, 1, 'hard'), 3.5)
  assert.equal(score(3, 1, 'pieman'), 5)
  assert.equal(score(1000, 1, 'hard'), 74)
  assert.equal(score(1000, 1, 'pieman'), 99)
  assert.equal(score(0, 10, 'normal'), 0)
})

test('revised formulas and original version remain explicit', () => {
  assert.equal(score(3, 1, 'normal', 1), 0.5)
  assert.equal(score(3, 1, 'hard', 1), 1.1)
  assert.equal(score(3, 1, 'pieman', 1), 2)
})
