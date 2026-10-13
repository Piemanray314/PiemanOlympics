import assert from 'node:assert/strict'
import test from 'node:test'
import { blueCount, initialState, recallDelay, score, sizeFor, tilePosition, transition } from './logic.ts'
import { difficulties } from '../shared/run.ts'

test('Jumble follows board/blue thresholds and finishes after 25 complete boards in every mode', () => {
  assert.deepEqual([1, 3, 5, 8, 12, 16, 20].map(r => [sizeFor(r), blueCount(r, 'normal')]), [[4, 1], [4, 2], [5, 3], [6, 4], [7, 5], [8, 6], [9, 7]])
  for (const difficulty of difficulties) {
    let now = 0
    let state = transition({ ...initialState, difficulty }, { type: 'start', now, random: () => 0.2 })
    for (let round = 0; round < 25; round++) {
      now += recallDelay(difficulty)
      state = transition(state, { type: 'tick', now })
      assert.equal(state.stage, 'recall')
      assert.equal(new Set(state.tiles.map(t => t.to)).size, state.tiles.length)
      for (const t of state.tiles.filter(t => t.blue)) state = transition(state, { type: 'input', now: ++now, id: t.id, round, random: () => 0.4 })
      assert.equal(state.cleared, round + 1)
    }
    assert.equal(state.phase, 'final')
    assert.equal(score(25, difficulty), difficulty === 'normal' ? 75 : difficulty === 'hard' ? 100 : 175)
    assert.equal(transition(state, { type: 'input', now: now + 1, id: 0, round: 24 }), state)
    assert.equal(transition(state, { type: 'menu' }).tiles.length, 0)
  }
})
test('Jumble ignores early/stale/duplicate input, moves linearly on Pieman, and reveals failure for one second', () => {
  let state = transition({ ...initialState, difficulty: 'pieman' }, { type: 'start', now: 0, random: () => 0.8 })
  assert.equal(transition(state, { type: 'input', now: 500, id: 0, round: 0 }).selected.length, 0)
  state = transition(state, { type: 'tick', now: 1500 })
  assert.equal(state.stage, 'move')
  assert.ok(Number.isFinite(tilePosition(state.tiles[0], state).x))
  state = transition(state, { type: 'tick', now: 2000 })
  assert.equal(state.stage, 'pause')
  state = transition(state, { type: 'tick', now: 3000, random: () => 0.2 })
  assert.equal(state.secondMove, true)
  state = transition(state, { type: 'tick', now: 4000 })
  state = transition(state, { type: 'input', now: 4001, id: 0, round: -1 })
  assert.equal(state.selected.length, 0)
  state = transition(state, { type: 'input', now: 4002, id: 0, round: 0 })
  state = transition(state, { type: 'input', now: 4003, id: 0, round: 0 })
  assert.deepEqual(state.selected, [0])
  state = transition(state, { type: 'input', now: 4004, id: 2, round: 0 })
  assert.equal(state.stage, 'failure')
  assert.equal(transition(state, { type: 'tick', now: 5003 }).phase, 'active')
  assert.equal(transition(state, { type: 'tick', now: 9999 }).elapsedMs, 5004)
})
