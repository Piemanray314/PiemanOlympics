import assert from 'node:assert/strict'
import test from 'node:test'
import { config, initialState, makeBoard, penaltySeconds, score, transition } from './logic.ts'
import { difficulties } from '../shared/run.ts'

test('Absolution makes unique approved boards and applies capped exponential scores with penalty seconds', () => {
  for (const difficulty of difficulties) {
    const board = makeBoard(difficulty)
    const c = config[difficulty]
    assert.equal(board.length, c.rows * c.columns)
    assert.equal(new Set(board.map(t => `${t.color}:${t.symbol}`)).size, board.length)
    assert.equal(score(c.offset * 1000, 0, difficulty), c.cap)
    assert.equal(score(0, 0, difficulty), c.cap)
    assert.equal(score(c.offset * 1000, 1, difficulty), score((c.offset + 1) * 1000, 0, difficulty))
    assert.equal(score(c.offset * 1000, 3, difficulty), score((c.offset + 6) * 1000, 0, difficulty))
    assert.equal(score(c.offset * 1000, 1, difficulty, 2), score((c.offset + 3) * 1000, 0, difficulty, 2))
  }
  const hard = makeBoard('hard')
  assert.equal(new Set(hard.map(t => t.color)).size, 5)
  hard.forEach(t => assert.equal(hard.filter(other => other.color === t.color).length, 3))
  assert.ok(makeBoard('pieman').every(t => t.color === 'white'))
  assert.ok(makeBoard('normal').every(t => t.color !== 'white'))
  assert.ok(makeBoard('hard').every(t => t.color !== 'white'))
  assert.equal(score(3000, 0, 'normal', 1), 50)
  assert.equal(score(8000, 0, 'hard', 1), 100)
  assert.equal(score(15000, 0, 'pieman', 1), 160)
})

test('Absolution penalties grow by one second on each mistake without changing original versions', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(m => penaltySeconds(m)), [0, 1, 3, 6, 10, 15])
  assert.deepEqual([0, 1, 2, 3].map(m => penaltySeconds(m, 2)), [0, 3, 6, 9])
})
test('stopwatch includes memorization; mistakes reveal cells permanently, and every tile still must be removed', () => {
  let state = transition(initialState, { type: 'start', now: 0 })
  state = transition(state, { type: 'recall', now: 10000, random: () => 0 })
  assert.equal(state.elapsedMs, 10000)
  state = transition(state, { type: 'input', now: 11000, cell: 1, target: 0 })
  assert.equal(state.mistakes, 1)
  assert.deepEqual(state.revealed, [1])
  assert.equal(state.target, 0)
  for (let cell = 0; cell < 9; cell++) {
    state = transition(state, { type: 'input', now: 12000 + cell, cell, target: cell, random: () => 0 })
  }
  assert.equal(state.phase, 'final')
  assert.equal(state.removed.length, 9)
  assert.equal(state.elapsedMs, 12008)
  assert.equal(transition(state, { type: 'input', now: 13000, cell: 1, target: 0 }), state)
})
test('stale preview input and removed tiles cannot change the next question', () => {
  let state = transition(transition(initialState, { type: 'start', now: 0 }), { type: 'recall', now: 1, random: () => 0 })
  state = transition(state, { type: 'input', now: 2, cell: 0, target: 0, random: () => 0 })
  assert.equal(state.target, 1)
  state = transition(state, { type: 'input', now: 3, cell: 1, target: 0 })
  state = transition(state, { type: 'input', now: 4, cell: 0, target: 1 })
  assert.equal(state.attempts.length, 1)
  assert.equal(state.mistakes, 0)
})
