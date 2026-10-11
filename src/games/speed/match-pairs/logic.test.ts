import assert from 'node:assert/strict'
import test from 'node:test'
import type { Difficulty } from '../shared/grid.ts'
import { config, createBoard, initialState, score, transition } from './logic.ts'

for (const difficulty of ['normal', 'hard', 'pieman'] as Difficulty[]) {
  test(`${difficulty}: full board, exact pairs, symbols and palette`, () => {
    for (let i = 0; i < 50; i++) {
      const cells = createBoard(difficulty)
      assert.equal(cells.length, config[difficulty].columns * config[difficulty].rows)
      assert.equal(new Set(cells.map((cell) => cell.id)).size, cells.length)
      const pairs = new Map<number, typeof cells>()
      for (const cell of cells) pairs.set(cell.pair, [...pairs.get(cell.pair) ?? [], cell])
      for (const pair of pairs.values()) { assert.equal(pair.length, 2); assert.equal(pair[0].symbol, pair[1].symbol); assert.equal(pair[0].color, pair[1].color) }
      assert.equal(new Set(cells.map((cell) => cell.symbol)).size, difficulty === 'normal' ? 1 : cells.length / 2)
      assert.equal(new Set(cells.map((cell) => cell.color)).size, difficulty === 'pieman' ? 1 : 10)
    }
  })
  test(`${difficulty}: deselection, mismatch, clear, inactive input and restart`, () => {
    let state = transition({ ...initialState, difficulty }, { type: 'start', now: 100 })
    const a = state.cells[0]
    const wrong = state.cells.find((cell) => cell.pair !== a.pair)!
    state = transition(state, { type: 'input', id: a.id, now: 110 })
    assert.equal(state.selected, a.id)
    state = transition(state, { type: 'input', id: a.id, now: 120 })
    assert.equal(state.selected, null)
    assert.equal(state.mistakes, 0)
    state = transition(state, { type: 'input', id: a.id, now: 130 })
    state = transition(state, { type: 'input', id: wrong.id, now: 140 })
    assert.equal(state.mistakes, 1)
    assert.equal(state.selected, null)
    while (state.cells.length) {
      const a = state.cells[0], b = state.cells.find((cell) => cell.id !== a.id && cell.pair === a.pair)!
      state = transition(state, { type: 'input', id: a.id, now: 2000 })
      state = transition(state, { type: 'input', id: b.id, now: 2100 })
    }
    assert.equal(state.phase, 'final')
    assert.equal(state.elapsedMs, 2000)
    assert.equal(state.pairsMatched, config[difficulty].columns * config[difficulty].rows / 2)
    assert.strictEqual(transition(state, { type: 'input', id: 0, now: 2200 }), state)
    const restarted = transition(state, { type: 'start', now: 3000 })
    assert.equal(restarted.mistakes, 0)
    assert.equal(restarted.pairsMatched, 0)
  })
  test(`${difficulty}: exponential cap, time penalties and monotonic score`, () => {
    const { cap, base, offset } = config[difficulty]
    assert.equal(score(0, 0, difficulty), cap)
    assert.equal(score(offset * 1000, 0, difficulty), cap)
    assert.equal(score(10000, 1, difficulty), score(11000, 0, difficulty))
    const expected = Math.floor(Math.min(cap, cap * base ** (-30 + offset)) * 10 + 0.5) / 10
    assert.equal(score(30000, 0, difficulty), expected)
    let previous: number = cap
    for (let x = 0; x <= 100000; x += 17) { const value = score(x, 0, difficulty); assert.ok(value <= previous && value >= 0); previous = value }
  })
}

test('revised formulas and original version remain explicit', () => {
  assert.equal(score(30000, 0, 'normal'), Math.floor(50 * 1.1 ** (-30 + 2.5) * 10 + 0.5) / 10)
  assert.equal(score(30000, 0, 'hard'), Math.floor(75 * 1.08 ** (-30 + 5) * 10 + 0.5) / 10)
  assert.equal(score(30000, 0, 'normal', 1), Math.floor(50 * 1.1 ** (-30 + 3) * 10 + 0.5) / 10)
  assert.equal(score(30000, 0, 'hard', 1), Math.floor(75 * 1.05 ** (-30 + 5) * 10 + 0.5) / 10)
})
