import assert from 'node:assert/strict'
import test from 'node:test'
import { averageReaction, finalScore, initialState, reactionAwardTenths, roundHalfAwayFromZero, runningTenths, transition, type Difficulty, type ReactionState } from './logic.ts'

test('legacy version 3 scoring points, negative awards, and difficulty bonuses', () => {
  const values = [[0, 11], [90, 11], [100, 11], [110, 10.7], [120, 10.3], [130, 10], [140, 9], [150, 8], [160, 7], [180, 6], [200, 5], [210, 4.5], [220, 4], [240, 3.5], [260, 3], [280, 2.5], [300, 2], [325, 1.5], [350, 1], [375, 0.5], [400, 0], [450, -1], [1000, -12]]
  for (const [ms, base] of values) {
    assert.equal(reactionAwardTenths(ms, 'normal', 3), base * 10)
    assert.equal(reactionAwardTenths(ms, 'hard', 3), base * 10 + 20)
    assert.equal(reactionAwardTenths(ms, 'pieman', 3), base * 10 + 40)
  }
  assert.throws(() => reactionAwardTenths(-1, 'normal', 3))
  assert.throws(() => reactionAwardTenths(NaN, 'normal', 3))
})

test('explicit half-away-from-zero rounding, including negative exact halves', () => {
  for (const [input, expected] of [[0.5, 1], [-0.5, -1], [12.5, 13], [-12.5, -13], [12.49, 12], [-12.49, -12], [12.51, 13], [-12.51, -13], [0, 0]]) assert.equal(roundHalfAwayFromZero(input), expected)
  assert.equal(reactionAwardTenths(155.5, 'normal', 3), 75)
  assert.equal(reactionAwardTenths(155.51, 'normal', 3), 74)
  assert.equal(reactionAwardTenths(402.5, 'normal', 3), -1)
  assert.equal(reactionAwardTenths(462.5, 'normal', 3), -13)
  assert.equal(reactionAwardTenths(462.49, 'normal', 3), -12)
  assert.equal(reactionAwardTenths(222, 'normal', 3), 40)
  assert.equal(reactionAwardTenths(222.001, 'normal', 3), 39)
  assert.equal(reactionAwardTenths(101.5, 'normal', 3), 110)
  assert.equal(reactionAwardTenths(101.501, 'normal', 3), 109)
  assert.equal(reactionAwardTenths(128.5, 'normal', 3), 101)
  assert.throws(() => roundHalfAwayFromZero(Infinity))
})

test('new maxima and legacy scoring remain explicit and separate', () => {
  for (const [mode, maximum] of [['normal', 55], ['hard', 65], ['pieman', 75]] as const) {
    assert.equal(reactionAwardTenths(100, mode) * 5 / 10, maximum)
    assert.equal(reactionAwardTenths(100, mode, 1) * 5 / 10, maximum + 10)
  }
  assert.equal(reactionAwardTenths(300, 'normal', 2), 0)
  assert.equal(reactionAwardTenths(300, 'normal', 3), 20)
  assert.throws(() => reactionAwardTenths(100, 'normal', 5))
})

test('running total remains negative; only final score is clamped; raw means preserved', () => {
  const rounds = [{ reactionMs: 301.123, awardTenths: -1, penaltyPoints: 2 }, { reactionMs: 101.567, awardTenths: 128, penaltyPoints: 0 }]
  assert.equal(runningTenths(rounds.slice(0, 1)), -21)
  assert.equal(finalScore(rounds.slice(0, 1)), 0)
  assert.equal(runningTenths(rounds, 3), 77)
  assert.equal(finalScore(rounds), 10.7)
  assert.equal(averageReaction(rounds), (301.123 + 101.567) / 2)
})

function successfulRound(state: ReactionState, ms = 123.456): ReactionState {
  return transition(transition(state, { type: 'red', now: 100 }), { type: 'input', now: 100 + ms })
}
test('five successful rounds exactly; invalid and duplicate inputs cannot advance states', () => {
  let state = initialState()
  assert.equal(transition(state, { type: 'input', now: 0 }), state)
  state = transition(state, { type: 'start' })
  assert.equal(state.penaltyPoints, 0)
  assert.equal(transition(state, { type: 'start' }), state)
  state = transition(state, { type: 'input', now: 0 })
  state = transition(state, { type: 'input', now: 1 })
  assert.equal(state.rounds.length, 0)
  assert.equal(state.penaltyPoints, 2)
  for (let i = 0; i < 5; i++) {
    state = successfulRound(state)
    assert.equal(state.rounds.length, i + 1)
    assert.equal(state.phase, i === 4 ? 'final' : 'round-result')
    assert.equal(transition(state, { type: 'input', now: 999 }), state)
    if (i < 4) {
      state = transition(state, { type: 'continue' })
      assert.equal(state.penaltyPoints, 0)
      assert.equal(transition(state, { type: 'continue' }), state)
    }
  }
  assert.equal(transition(state, { type: 'continue' }), state)
  const menu = transition(state, { type: 'menu' })
  assert.equal(menu.phase, 'title')
  assert.equal(menu.difficulty, state.difficulty)
  assert.deepEqual(menu.rounds, [])
  const restarted = transition(state, { type: 'start' })
  assert.deepEqual(restarted.rounds, [])
  assert.equal(restarted.phase, 'waiting')
})

test('penalties per difficulty; interrupted round discarded while completed rounds persist', () => {
  for (const mode of ['normal', 'hard', 'pieman'] as Difficulty[]) {
    let state = transition(initialState(mode), { type: 'start' })
    state = successfulRound(state)
    state = transition(state, { type: 'continue' })
    state = transition(state, { type: 'input', now: 0 })
    assert.equal(state.penaltyPoints, mode === 'pieman' ? 2 : 1)
    for (const phase of ['waiting', 'red'] as const) {
      const interrupted = transition({ ...state, phase, redOnset: phase === 'red' ? 1 : null }, { type: 'interrupt' })
      assert.equal(interrupted.phase, 'interrupted')
      assert.equal(interrupted.penaltyPoints, 0)
      assert.equal(interrupted.redOnset, null)
      assert.equal(interrupted.rounds.length, 1)
      assert.equal(transition(interrupted, { type: 'input', now: 999 }), interrupted)
      const retried = transition(interrupted, { type: 'retry' })
      assert.equal(retried.phase, 'waiting')
      assert.equal(retried.rounds.length, 1)
      assert.equal(retried.penaltyPoints, 0)
    }
  }
})
