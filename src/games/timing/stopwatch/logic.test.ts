import assert from 'node:assert/strict'
import test from 'node:test'
import { award, displayTime, initialState, maxPoints, opacity, score, targets, transition } from './logic.ts'

test('Stopwatch awards are symmetric, capped and zero outside 500ms / 500n windows', () => {
  for (const mode of ['normal', 'hard', 'pieman'] as const) {
    for (const n of mode === 'pieman' ? [1, 1.5, 2] : [1]) {
      const perfect = { stoppedMs: targets[mode], speed: n, errorMs: 0 }
      assert.equal(score(Array(5).fill(perfect), mode), maxPoints[mode])
      assert.equal(award(-100, mode, n), award(100, mode, n))
      const window = 500 * n
      assert.equal(award(window, mode, n), 0)
      assert.equal(award(window + 1, mode, n), 0)
      assert.equal(award(100000, mode, n), 0)
    }
  }
  assert.equal(award(250, 'normal'), 0.625)
  assert.equal(award(250, 'hard'), 5)
  assert.equal(award(500, 'pieman', 2), 7.5)
})
test('Stopwatch fades by real time while its hidden Pieman speed controls displayed time', () => {
  assert.equal(opacity(999999, 'normal'), 1)
  assert.equal(opacity(1000, 'hard'), 1)
  assert.equal(opacity(2000, 'hard'), 0.5)
  assert.equal(opacity(3000, 'hard'), 0)
  assert.equal(opacity(1500, 'pieman'), 0.5)
  assert.equal(opacity(2000, 'pieman'), 0)
  assert.equal(displayTime(5000, 2), '10.000')
})
test('Stopwatch preserves only completed attempts on interruption and requires explicit continuation', () => {
  let s = transition(initialState, { type: 'start', now: 0 })
  s = transition(s, { type: 'input', now: 5000 })
  assert.equal(s.phase, 'round-result')
  assert.equal(transition(s, { type: 'input', now: 5010 }), s)
  s = transition(s, { type: 'continue', now: 5100 })
  s = transition(s, { type: 'tick', now: 7100 })
  s = transition(s, { type: 'interrupt' })
  assert.equal(s.attempts.length, 1)
  assert.equal(s.phase, 'interrupted')
  s = transition(s, { type: 'retry', now: 8000 })
  assert.equal(s.elapsedMs, 0)
  for (let i = 1; i < 5; i++) {
    s = transition(s, { type: 'input', now: s.startedAt + 5000 })
    if (i < 4) s = transition(s, { type: 'continue', now: s.startedAt + 5001 })
  }
  assert.equal(s.phase, 'final')
  assert.equal(score(s.attempts, s.difficulty), 50)
  const restart = transition(s, { type: 'start', now: 100000 })
  assert.equal(restart.attempts.length, 0)
  assert.equal(transition(s, { type: 'menu' }).phase, 'title')
})
test('Stopwatch Pieman rerolls speed per attempt and has no automatic timeout', () => {
  let s = transition({ ...initialState, difficulty: 'pieman' }, { type: 'start', now: 0, random: () => 1 })
  assert.equal(s.speed, 2)
  s = transition(s, { type: 'input', now: 5000 })
  assert.equal(s.attempts[0].errorMs, 0)
  s = transition(s, { type: 'continue', now: 5100, random: () => 0 })
  assert.equal(s.speed, 1)
  s = transition(s, { type: 'tick', now: 1000000 })
  assert.equal(s.phase, 'active')
})
