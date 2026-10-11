import assert from 'node:assert/strict'
import test from 'node:test'
import type { Difficulty } from '../shared/grid.ts'
import { config, createBoard, initialState, score, transition } from './logic.ts'

for (const difficulty of ['normal', 'hard', 'pieman'] as Difficulty[]) {
  test(`${difficulty}: unique symbols, complete grid and approved colors`, () => {
    for (let i = 0; i < 50; i++) {
      const cells = createBoard(difficulty)
      assert.equal(cells.length, config[difficulty].columns * config[difficulty].rows)
      assert.equal(new Set(cells.map((cell) => cell.symbol)).size, cells.length)
      assert.equal(new Set(cells.map((cell) => cell.color)).size, difficulty === 'normal' ? 3 : difficulty === 'hard' ? 10 : 1)
      if (difficulty === 'pieman') assert.ok(cells.every((cell) => cell.color === 'white'))
    }
  })
  test(`${difficulty}: wrong input retains target; clear, finish and restart`, () => {
    let state = transition({ ...initialState, difficulty }, { type: 'start', now: 100 })
    const target = state.target
    state = transition(state, { type: 'input', id: state.cells.find((cell) => cell.id !== target)!.id, now: 200 })
    assert.equal(state.target, target)
    assert.equal(state.mistakes, 1)
    while (state.cells.length) {
      const id = state.target
      state = transition(state, { type: 'input', id, now: 1000 })
      assert.ok(!state.cells.some((cell) => cell.id === id))
    }
    assert.equal(state.phase, 'final')
    assert.equal(state.removed, config[difficulty].columns * config[difficulty].rows)
    assert.equal(state.elapsedMs, 900)
    assert.strictEqual(transition(state, { type: 'tick', now: 99999 }), state)
    assert.equal(transition(state, { type: 'start', now: 2000 }).removed, 0)
  })
  test(`${difficulty}: score cap, penalty time and exponential formula`, () => {
    const { cap, base, offset } = config[difficulty]
    assert.equal(score(offset * 1000, 0, difficulty), cap)
    assert.equal(score(10000, 1, difficulty), score(11000, 0, difficulty))
    assert.equal(score(30000, 0, difficulty), Math.floor(Math.min(cap, cap * base ** (-30 + offset)) * 10 + 0.5) / 10)
    assert.ok(score(30000, 2, difficulty) <= score(30000, 1, difficulty))
  })
}
