import assert from 'node:assert/strict'
import test from 'node:test'
import { secondaryColors, standardColors } from '../../shared/colors.ts'
import type { Difficulty } from '../shared/grid.ts'
import { boardSettings, finalScore, generateBoard, initialState, transition, uniqueScoreTenths } from './logic.ts'

function seeded(seed: number) {
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32 }
}

test('Unique expands at the exact square thresholds and retains each mode capacity', () => {
  assert.deepEqual(boardSettings('normal', 1), { size: 6, count: 3 })
  assert.deepEqual(boardSettings('normal', 17), { size: 6, count: 19 })
  assert.deepEqual(boardSettings('normal', 18), { size: 7, count: 20 })
  assert.deepEqual(boardSettings('normal', 34), { size: 8, count: 36 })
  assert.deepEqual(boardSettings('normal', 1000), { size: 8, count: 64 })
  assert.deepEqual(boardSettings('hard', 1), { size: 8, count: 10 })
  assert.deepEqual(boardSettings('hard', 41), { size: 9, count: 50 })
  assert.deepEqual(boardSettings('hard', 51), { size: 10, count: 60 })
  assert.deepEqual(boardSettings('hard', 1000), { size: 10, count: 100 })
  assert.deepEqual(boardSettings('pieman', 1), { size: 10, count: 20 })
  assert.deepEqual(boardSettings('pieman', 1000), { size: 10, count: 100 })
})

test('Unique always has exactly one singleton and the required exact pairs, including full boards', () => {
  for (const mode of ['normal', 'hard', 'pieman'] as Difficulty[]) {
    const random = seeded(510)
    const seen = new Set<string>()
    for (let i = 1; i < 1000; i++) {
      const board = generateBoard(mode, i, i === 999 ? () => 0 : random)
      const counts = new Map<string, number>()
      for (const square of board.squares) { counts.set(square.color, (counts.get(square.color) ?? 0) + 1); seen.add(square.color) }
      assert.equal([...counts.values()].filter((count) => count === 1).length, 1)
      assert.equal(counts.get(board.squares.find((square) => square.cell === board.correctCell)!.color), 1)
      if (mode === 'hard') assert.equal([...counts.values()].filter((count) => count === 2).length, 1)
      if (mode === 'pieman') assert.equal([...counts.values()].filter((count) => count === 2).length, 3)
      assert.equal(new Set(board.squares.map((square) => square.cell)).size, board.squares.length)
      assert.equal(board.squares.length, boardSettings(mode, i).count)
      assert.ok(board.squares.every((square) => square.cell >= 0 && square.cell < board.size ** 2))
    }
    assert.deepEqual(seen, new Set(mode === 'pieman' ? [...standardColors, ...secondaryColors] : standardColors))
  }
})

test('Unique scores in exact tenths, subtracts wrong answers once and clamps only final scores', () => {
  assert.equal(uniqueScoreTenths(3, 1, 'normal'), 20)
  assert.equal(uniqueScoreTenths(3, 1, 'hard'), 41)
  assert.equal(uniqueScoreTenths(3, 1, 'pieman'), 95)
  assert.equal(uniqueScoreTenths(0, 2, 'pieman'), -20)
  assert.equal(finalScore(0, 2, 'pieman'), 0)
  assert.equal(finalScore(3, 1, 'normal'), 2)
  assert.equal(finalScore(3, 1, 'hard'), 4.1)
  assert.equal(finalScore(5, 0, 'pieman'), 17.5)
  assert.equal(uniqueScoreTenths(3, 1, 'normal', 1), 8)
  assert.equal(uniqueScoreTenths(3, 1, 'hard', 1), 20)
  assert.equal(uniqueScoreTenths(3, 1, 'pieman', 1), 32)
  assert.equal(finalScore(3, 1, 'normal', 1), 0.8)
  assert.throws(() => uniqueScoreTenths(3, 1, 'normal', 3))
})

test('Unique Normal/Hard color counts follow the square-root floor and retain their feasible maxima', () => {
  for (const mode of ['normal', 'hard'] as Difficulty[]) {
    for (let boardNumber = 1; boardNumber <= 120; boardNumber++) {
      const { count } = boardSettings(mode, boardNumber)
      const max = mode === 'normal' ? 1 + Math.min(9, Math.floor((count - 1) / 2)) : 2 + Math.min(8, Math.floor((count - 3) / 3))
      const min = Math.max(mode === 'normal' ? 2 : 3, Math.floor(Math.sqrt(count)))
      for (const random of [() => 0, () => 0.999999, seeded(boardNumber)]) {
        const board = generateBoard(mode, boardNumber, random)
        const colors = new Set(board.squares.map((square) => square.color)).size
        assert.ok(colors >= min && colors <= max, `${mode}, ${count} squares: ${colors} colors, expected ${min}–${max}`)
      }
      assert.equal(new Set(generateBoard(mode, boardNumber, () => 0).squares.map((square) => square.color)).size, min)
      assert.equal(new Set(generateBoard(mode, boardNumber, () => 0.999999).squares.map((square) => square.color)).size, max)
    }
  }
  // Pieman retains its original full range, including five colors at the low end.
  assert.equal(new Set(generateBoard('pieman', 81, () => 0).squares.map((square) => square.color)).size, 5)
  assert.equal(new Set(generateBoard('pieman', 81, () => 0.999999).squares.map((square) => square.color)).size, 20)
})

test('Unique freezes for one second without pausing; wrong boards progress but never earn points', () => {
  let state = transition(initialState(), { type: 'start', now: 100 }, () => 0)
  const wrong = state.board!.squares.find((square) => square.cell !== state.board!.correctCell)!.cell
  state = transition(state, { type: 'input', now: 200, cell: wrong, boardNumber: 1 })
  assert.equal(state.phase, 'frozen')
  assert.equal(state.wrongAnswers, 1)
  assert.equal(state.completedBoards, 0)
  assert.equal(state.wrongCell, wrong)
  assert.equal(state.frozenUntil, 1200)
  assert.equal(transition(state, { type: 'input', now: 300, cell: state.board!.correctCell, boardNumber: 1 }), state)
  state = transition(state, { type: 'tick', now: 1199 })
  assert.equal(state.phase, 'frozen')
  assert.equal(state.remainingMs, 38_901)
  state = transition(state, { type: 'tick', now: 1200 }, () => 0)
  assert.equal(state.phase, 'active')
  assert.equal(state.board!.number, 2)
  assert.equal(state.board!.squares.length, 4)
  assert.equal(state.completedBoards, 0)
  assert.equal(transition(state, { type: 'input', now: 1201, cell: state.board!.correctCell, boardNumber: 1 }), state)
  state = transition(state, { type: 'input', now: 1300, cell: state.board!.correctCell, boardNumber: 2 }, () => 0)
  assert.equal(state.completedBoards, 1)
  assert.equal(state.board!.number, 3)
  assert.equal(state.board!.squares.length, 5)
  assert.equal(state.wrongCell, null)
})

test('Unique expiry wins over frozen feedback and inputs, including delayed hidden-tab ticks', () => {
  let state = transition(initialState('hard'), { type: 'start', now: 100 }, () => 0)
  const wrong = state.board!.squares.find((square) => square.cell !== state.board!.correctCell)!.cell
  state = transition(state, { type: 'input', now: 39_900, cell: wrong, boardNumber: 1 })
  const expired = transition(state, { type: 'tick', now: 40_100 })
  assert.equal(expired.phase, 'final')
  assert.equal(expired.board!.number, 1)
  assert.equal(expired.wrongAnswers, 1)
  assert.equal(expired.frozenUntil, null)
  assert.equal(transition(expired, { type: 'input', now: 40_101, cell: expired.board!.correctCell, boardNumber: 1 }), expired)
  assert.equal(transition(state, { type: 'tick', now: 80_000 }).phase, 'final')
  const active = transition(initialState(), { type: 'start', now: 0 }, () => 0)
  const late = transition(active, { type: 'input', now: 40_000, cell: active.board!.correctCell, boardNumber: 1 })
  assert.equal(late.completedBoards, 0)
  assert.equal(late.phase, 'final')
  const restart = transition(expired, { type: 'start', now: 50_000 })
  assert.equal(restart.wrongAnswers, 0)
  assert.equal(restart.completedBoards, 0)
  assert.equal(restart.deadline, 90_000)
  assert.equal(transition(expired, { type: 'menu' }).difficulty, 'hard')
})
