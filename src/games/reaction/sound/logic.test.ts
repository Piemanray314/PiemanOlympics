import assert from 'node:assert/strict'
import test from 'node:test'
import { averageReaction, difficulties, finalScore, initialState, reactionAwardTenths, roundHalfAwayFromZero, runningTenths, transition, type Difficulty } from './logic.ts'

test('Sound uses t=220 with bonuses and explicit half-away rounding', () => {
  for (const mode of Object.keys(difficulties) as Difficulty[]) {
    assert.equal(reactionAwardTenths(220, mode), 50 + difficulties[mode].bonus * 10)
    assert.equal(reactionAwardTenths(100, mode) * 5 / 10, 55 + difficulties[mode].bonus * 5)
    assert.equal(reactionAwardTenths(660, mode), difficulties[mode].bonus * 10)
  }
  assert.equal(roundHalfAwayFromZero(-0.5), -1)
  assert.equal(roundHalfAwayFromZero(0.5), 1)
  for (const ms of [-1, NaN, Infinity]) assert.throws(() => reactionAwardTenths(ms, 'normal'))
})

test('preparation blocks scoring; early/first-Pop inputs penalize without ending the round', () => {
  for (const difficulty of Object.keys(difficulties) as Difficulty[]) {
    let state = transition(initialState(difficulty), { type: 'start' })
    assert.equal(state.phase, 'preparing')
    assert.equal(transition(state, { type: 'input', reactionMs: 100, timingMethod: 'output-timestamp' }), state)
    state = transition(state, { type: 'ready' })
    state = transition(state, { type: 'input', reactionMs: -0.0001, timingMethod: 'output-timestamp' })
    assert.equal(state.phase, 'waiting')
    assert.equal(state.penaltyPoints, difficulties[difficulty].penalty)
    assert.equal(transition(state, { type: 'input', reactionMs: NaN, timingMethod: 'output-timestamp' }), state)
    state = transition(state, { type: 'input', reactionMs: 220.123456, timingMethod: 'output-timestamp' })
    assert.equal(state.phase, 'round-result')
    assert.equal(state.rounds[0].reactionMs, 220.123456)
    assert.equal(state.rounds[0].timingMethod, 'output-timestamp')
    assert.equal(transition(state, { type: 'input', reactionMs: 300, timingMethod: 'output-timestamp' }), state)
  }
})

test('five rounds, interrupted preparation/playback, explicit retry, Return and restart', () => {
  let state = transition(initialState('pieman'), { type: 'start' })
  for (let i = 0; i < 5; i++) {
    state = transition(state, { type: 'interrupt' })
    assert.equal(state.rounds.length, i)
    assert.equal(state.phase, 'interrupted')
    assert.equal(transition(state, { type: 'ready' }), state)
    state = transition(state, { type: 'retry' })
    state = transition(state, { type: 'ready' })
    state = transition(state, { type: 'input', reactionMs: -500, timingMethod: 'estimated-output' })
    state = transition(state, { type: 'interrupt' })
    assert.equal(state.penaltyPoints, 0)
    state = transition(transition(state, { type: 'retry' }), { type: 'ready' })
    state = transition(state, { type: 'input', reactionMs: 220, timingMethod: 'estimated-output' })
    assert.equal(state.phase, i === 4 ? 'final' : 'round-result')
    if (i < 4) state = transition(state, { type: 'continue' })
  }
  assert.equal(finalScore(state.rounds), 45)
  assert.equal(averageReaction(state.rounds), 220)
  assert.deepEqual(transition(state, { type: 'menu' }), initialState('pieman'))
  assert.equal(transition(state, { type: 'start' }).rounds.length, 0)
  const negative = [{ reactionMs: 3000, awardTenths: -40, penaltyPoints: 2, timingMethod: 'estimated-output' as const }]
  assert.equal(runningTenths(negative), -60)
  assert.equal(finalScore(negative), 0)
})
