import assert from 'node:assert/strict'
import test from 'node:test'
import { initialState, score, transition } from './logic.ts'

test('Normal alternates; Hard rotates counterclockwise', () => {
  for (const difficulty of ['normal', 'hard'] as const) {
    let state = transition({ ...initialState, difficulty }, { type: 'start', now: 100 })
    const expected = difficulty === 'normal' ? [0, 1, 0, 1, 0] : [0, 2, 3, 1, 0]
    for (const zone of expected) {
      assert.equal(state.red, zone)
      state = transition(state, { type: 'input', zone, now: 200 })
    }
    assert.equal(state.correct, 5)
  }
})
test('Pieman requires two correct clicks; wrong input does not reset progress', () => {
  let state = transition({ ...initialState, difficulty: 'pieman' }, { type: 'start', now: 0 })
  state = transition(state, { type: 'input', zone: 0, now: 100 })
  assert.equal(state.red, 0)
  state = transition(state, { type: 'input', zone: 1, now: 200 })
  assert.equal(state.wrong, 1)
  assert.equal(state.progress, 1)
  state = transition(state, { type: 'input', zone: 0, now: 300 })
  assert.equal(state.red, 2)
  assert.equal(state.correct, 2)
})
test('Deadline is absolute and late clicks cannot score; restart clears counters', () => {
  let state = transition(initialState, { type: 'start', now: 10 })
  state = transition(state, { type: 'input', zone: 0, now: 20 })
  state = transition(state, { type: 'input', zone: 0, now: 10020 })
  assert.equal(state.phase, 'final')
  assert.equal(state.correct, 1)
  assert.equal(state.elapsedMs, 10000)
  assert.strictEqual(transition(state, { type: 'input', zone: 0, now: 10021 }), state)
  assert.equal(transition(state, { type: 'start', now: 20000 }).wrong, 0)
})
test('Caps apply before penalties, zero floor, one final tenth', () => {
  assert.equal(score(1, 0, 'normal'), 0.5)
  assert.equal(score(1, 0, 'hard'), 0.6)
  assert.equal(score(1, 0, 'pieman'), 0.7)
  assert.equal(score(1000, 1, 'normal'), 49.5)
  assert.equal(score(1000, 1, 'hard'), 74.5)
  assert.equal(score(1000, 1, 'pieman'), 99.5)
  assert.equal(score(0, 1, 'normal'), 0)
})


test('Ready waits indefinitely; the first valid click starts and counts, including wrong clicks', () => {
  for (const difficulty of ['normal', 'hard', 'pieman'] as const) {
    let state = transition({ ...initialState, difficulty }, { type: 'start', now: 10 })
    assert.equal(state.phase, 'ready')
    assert.equal(transition(state, { type: 'tick', now: 60000 }).phase, 'ready')
    assert.equal(transition(state, { type: 'input', zone: -1, now: 60001 }).phase, 'ready')
    state = transition(state, { type: 'input', zone: 1, now: 60002 })
    assert.equal(state.startedAt, 60002)
    assert.equal(state.phase, 'active')
    assert.equal(state.wrong, 1)
    assert.equal(state.correct, 0)
    assert.equal(transition(state, { type: 'tick', now: 70001 }).phase, 'active')
    assert.equal(transition(state, { type: 'tick', now: 70002 }).phase, 'final')
    const reset = transition(state, { type: 'start', now: 80000 })
    assert.equal(reset.phase, 'ready')
    assert.equal(reset.wrong, 0)
  }
})
