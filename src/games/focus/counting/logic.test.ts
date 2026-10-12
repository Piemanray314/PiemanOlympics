import assert from 'node:assert/strict'
import test from 'node:test'
import { initialState, makeBoard, maxPoints, maximumRounds, score, sizeFor, transition } from './logic.ts'

test('Counting grids grow at approved rounds, softcaps retain tenths, and Pieman expands through 9x9', () => {
  assert.deepEqual([1, 3, 10, 24].map(r => sizeFor(r, 'normal')), [4, 5, 6, 7])
  assert.equal(sizeFor(19, 'hard'), 6)
  assert.equal(sizeFor(20, 'hard'), 7)
  assert.equal(sizeFor(6, 'pieman'), 5)
  assert.equal(sizeFor(7, 'pieman'), 6)
  assert.equal(sizeFor(62, 'pieman'), 9)
  assert.equal(score(21, 'normal'), 60.3)
  assert.equal(score(21, 'hard'), 80.4)
  assert.equal(score(21, 'pieman'), 120.6)
  assert.deepEqual(['normal', 'hard', 'pieman'].map(m => maxPoints(m as 'normal')), [79.2, 98.8, 145.2])
})
test('Counting uses the five-second absolute answer deadline and strictly numeric answers', () => {
  let state = transition(initialState, { type: 'start', now: 10, random: () => 0 })
  state = transition(state, { type: 'answer', value: '10', now: 1010 })
  assert.equal(state.answer, '')
  state = transition(state, { type: 'answer', value: '1x0', now: 3010 })
  assert.equal(state.answer, '10')
  assert.equal(state.deadline, 8010)
  assert.equal(transition(state, { type: 'confirm', now: 8010 }).reason, 'timeout')
  assert.equal(transition(state, { type: 'tick', now: 99000 }).elapsedMs, 8000)
})
test('Counting only ends on a saturated final board, with correct per-color counts', () => {
  for (const difficulty of ['normal', 'hard', 'pieman'] as const) {
    let now = 0
    let state = transition({ ...initialState, difficulty }, { type: 'start', now, random: () => 0.75 })
    while (state.phase === 'active') {
      now += 3000
      state = transition(state, { type: 'answer', now, value: state.correct })
      state = transition(state, { type: 'confirm', now: ++now, random: () => 0.75 })
      assert.ok(state.cleared <= maximumRounds[difficulty])
    }
    assert.equal(state.reason, 'saturated')
    assert.ok(state.colors.every(c => c !== 'white'))
    assert.equal(state.size, difficulty === 'pieman' ? 9 : 7)
    assert.equal(transition(state, { type: 'confirm', now: now + 1 }), state)
    assert.equal(transition(state, { type: 'menu' }).cleared, 0)
  }
  const hard = makeBoard(10, 'hard', () => 0)
  assert.equal(hard.correct, '0')
  assert.ok(hard.colors.every(c => c === 'lime'))
  assert.ok(makeBoard(9, 'hard', () => 0).colors.every(c => c !== 'lime'))
})
