import assert from 'node:assert/strict'
import test from 'node:test'
import { boardSize, initialState, score, transition } from './logic.ts'

test('Grid uses approved size boundaries, waits one second and shows tiles for two seconds', () => {
  for (const [count, size] of [[5,4],[7,4],[8,5],[10,5],[11,6],[14,6],[15,7],[20,7],[21,8],[28,8],[29,9],[36,9]]) assert.equal(boardSize(count), size)
  let state = transition(initialState, { type: 'start', now: 0 })
  assert.equal(transition(state, { type: 'tick', now: 999 }).stage, 'blank')
  state = transition(state, { type: 'tick', now: 1000 })
  assert.equal(state.stage, 'show')
  assert.equal(transition(state, { type: 'tick', now: 2999 }).stage, 'show')
  assert.equal(transition(state, { type: 'tick', now: 3000 }).stage, 'recall')
})
test('three errors reveal the board; repeated gray squares and stale board inputs cannot count', () => {
  let state = transition(transition(initialState, { type: 'start', now: 0 }), { type: 'tick', now: 3000 })
  const wrong = Array.from({ length: 16 }, (_, i) => i).filter(i => !state.targets.includes(i))
  state = transition(state, { type: 'input', cell: wrong[0], now: 3100, board: 0 })
  assert.equal(transition(state, { type: 'input', cell: wrong[0], now: 3101, board: 0 }).mistakes, 1)
  assert.equal(transition(state, { type: 'input', cell: wrong[1], now: 3101, board: -1 }).mistakes, 1)
  for (const [i, cell] of wrong.slice(1, 3).entries()) state = transition(state, { type: 'input', cell, now: 3200 + i, board: 0 })
  assert.equal(state.stage, 'reveal')
  assert.equal(state.reason, 'mistakes')
  assert.equal(transition(state, { type: 'continue', now: 3300 }).phase, 'final')
})
test('Hard S/E violations end immediately; Pieman starts green and wrong colors cost errors without selecting the cell', () => {
  for (const earlyEnd of [false, true]) {
    let state = transition(transition({ ...initialState, difficulty: 'hard' }, { type: 'start', now: 0 }), { type: 'tick', now: 3000 })
    if (earlyEnd) state = transition(state, { type: 'input', now: 3100, cell: state.start, board: 0 })
    state = transition(state, { type: 'input', now: 3200, cell: earlyEnd ? state.end : state.targets.find(i => i !== state.start && i !== state.end)!, board: 0 })
    assert.equal(state.reason, 'order')
  }
  let state = transition(transition({ ...initialState, difficulty: 'pieman' }, { type: 'start', now: 0 }), { type: 'tick', now: 3000 })
  assert.equal(state.green.length, 3)
  const blue = state.targets.find(i => !state.green.includes(i))!
  state = transition(state, { type: 'input', now: 3100, cell: blue, board: 0 })
  assert.equal(state.mistakes, 1)
  assert.equal(state.flash, blue)
  assert.equal(state.selected.length, 0)
  assert.equal(transition(state, { type: 'tick', now: 3400 }).flash, -1)
})
test('all 32 boards can be cleared; final check mark lasts one second before completion at 36 squares', () => {
  let now = 0
  let state = transition(initialState, { type: 'start', now })
  for (let board = 0; board < 32; board++) {
    now += 3000
    state = transition(state, { type: 'tick', now })
    for (const cell of state.targets) { now++; state = transition(state, { type: 'input', now, cell, board }) }
    assert.equal(state.cleared, board + 1)
    assert.equal(state.stage, 'success')
    assert.equal(transition(state, { type: 'tick', now: now + 999 }).stage, 'success')
    now += 1000
    state = transition(state, { type: 'tick', now })
  }
  assert.equal(state.targets.length, 36)
  assert.equal(state.stage, 'reveal')
  assert.equal(state.reason, 'complete')
  assert.deepEqual(['normal', 'hard', 'pieman'].map(mode => score(32, mode as 'normal')), [96, 128, 192])
})
