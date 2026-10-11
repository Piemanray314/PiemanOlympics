import assert from 'node:assert/strict'
import test from 'node:test'
import type { Difficulty } from '../shared/grid.ts'
import { boardSettings, generateBoard, initialState, transition, unityScore } from './logic.ts'

function seeded(seed: number) {
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32 }
}

test('Unity progression uses completed boards, scales grid sizes and caps square counts', () => {
  assert.deepEqual(boardSettings('normal', 0), { size: 4, count: 4 })
  assert.deepEqual(boardSettings('normal', 1), { size: 4, count: 4 })
  assert.deepEqual(boardSettings('normal', 2), { size: 4, count: 5 })
  assert.deepEqual(boardSettings('normal', 5), { size: 5, count: 6 })
  assert.deepEqual(boardSettings('normal', 15), { size: 7, count: 11 })
  assert.deepEqual(boardSettings('normal', 1000), { size: 7, count: 49 })
  assert.deepEqual(boardSettings('hard', 0), { size: 6, count: 10 })
  assert.deepEqual(boardSettings('hard', 5), { size: 7, count: 15 })
  assert.deepEqual(boardSettings('hard', 20), { size: 10, count: 30 })
  assert.deepEqual(boardSettings('hard', 1000), { size: 10, count: 100 })
  assert.deepEqual(boardSettings('pieman', 0), { size: 10, count: 16 })
  assert.deepEqual(boardSettings('pieman', 1000), { size: 10, count: 100 })
})

test('Unity boards have unique occupied cells, distinct shared colors and mixed states', () => {
  for (const mode of ['normal', 'hard', 'pieman'] as Difficulty[]) {
    const random = seeded(417)
    for (let completed = 0; completed < 160; completed++) {
      const board = generateBoard(mode, completed, random)
      assert.equal(board.number, completed + 1)
      assert.notEqual(board.colors[0], board.colors[1])
      assert.equal(new Set(board.squares.map((square) => square.state)).size, 2)
      assert.equal(new Set(board.squares.map((square) => square.cell)).size, board.squares.length)
      assert.ok(board.squares.every((square) => square.cell >= 0 && square.cell < board.size ** 2))
      assert.equal(board.squares.length, boardSettings(mode, completed).count)
    }
    assert.equal(new Set(generateBoard(mode, 0, () => 0).squares.map((square) => square.state)).size, 2)
  }
})

test('Unity floors the total at 1.4/2/2.7 and retains original-version multipliers', () => {
  for (let completed = 0; completed < 100; completed++) {
    assert.equal(unityScore(completed, 'normal'), Math.floor(completed * 1.4 + 1e-12))
    assert.equal(unityScore(completed, 'hard'), completed * 2)
    assert.equal(unityScore(completed, 'pieman'), Math.floor(completed * 2.7 + 1e-12))
    assert.equal(unityScore(completed, 'normal', 1), completed)
    assert.equal(unityScore(completed, 'hard', 1), Math.floor(completed * 1.4 + 1e-12))
    assert.equal(unityScore(completed, 'pieman', 1), completed * 2)
  }
  assert.equal(unityScore(5, 'normal'), 7)
  assert.equal(unityScore(5, 'hard'), 10)
  assert.equal(unityScore(5, 'pieman'), 13)
  assert.equal(unityScore(10, 'pieman'), 27)
  assert.throws(() => unityScore(5, 'normal', 3))
})

test('Unity counts toggles, rerolls only after unification, rejects stale cells and ends at the deadline', () => {
  let state = transition(initialState(), { type: 'start', now: 100 }, () => 0)
  const board = state.board!
  assert.equal(transition(state, { type: 'difficulty', difficulty: 'hard' }), state)
  assert.equal(transition(state, { type: 'input', now: 150, cell: -1, boardNumber: 1 }), state)
  const minority = board.squares.find((square) => square.state !== board.squares[0].state)!
  state = transition(state, { type: 'input', now: 200, cell: minority.cell, boardNumber: 1 }, () => 0)
  assert.equal(state.completedBoards, 1)
  assert.equal(state.toggles, 1)
  assert.equal(state.board!.number, 2)
  assert.equal(transition(state, { type: 'input', now: 201, cell: minority.cell, boardNumber: 1 }), state)
  const changed = state.board!.squares[0]
  state = transition(state, { type: 'input', now: 250, cell: changed.cell, boardNumber: 2 })
  assert.equal(state.completedBoards, 1)
  assert.equal(state.toggles, 2)
  assert.equal(state.board!.squares.find((square) => square.cell === changed.cell)!.state, 1 - changed.state)
  const before = state
  state = transition(state, { type: 'input', now: 40_100, cell: changed.cell, boardNumber: 2 })
  assert.equal(state.phase, 'final')
  assert.equal(state.toggles, before.toggles)
  assert.equal(state.remainingMs, 0)
  assert.equal(transition(state, { type: 'tick', now: 50_000 }), state)
  const restarted = transition(state, { type: 'start', now: 50_000 })
  assert.equal(restarted.completedBoards, 0)
  assert.equal(restarted.toggles, 0)
  assert.equal(restarted.deadline, 90_000)
  assert.equal(transition(state, { type: 'menu' }).phase, 'title')
  assert.equal(transition(before, { type: 'tick', now: Number.NaN }), before)
})
