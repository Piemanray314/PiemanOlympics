import assert from 'node:assert/strict'
import test from 'node:test'
import { averageReaction, difficulties, finalScore, initialState, reactionAwardTenths, roundHalfAwayFromZero, runningTenths, transition, type Difficulty } from './logic.ts'

test('Circles uses t=360 with bonuses, half-away rounding and raw reactions', () => {
  for (const mode of Object.keys(difficulties) as Difficulty[]) {
    assert.equal(reactionAwardTenths(360, mode), 50 + difficulties[mode].bonus * 10)
    assert.equal(reactionAwardTenths(300, mode, 1), 50 + difficulties[mode].bonus * 10)
    assert.equal(reactionAwardTenths(100, mode) * 5 / 10, 55 + difficulties[mode].bonus * 5)
    assert.equal(reactionAwardTenths(1080, mode), difficulties[mode].bonus * 10)
  }
  assert.equal(roundHalfAwayFromZero(-0.5), -1)
  assert.equal(roundHalfAwayFromZero(0.5), 1)
  for (const ms of [-1, NaN, Infinity]) assert.throws(() => reactionAwardTenths(ms, 'normal'))
})

test('misses are free; wrong-circle hits penalize without ending or restarting red', () => {
  for (const difficulty of Object.keys(difficulties) as Difficulty[]) {
    let state = transition(initialState(difficulty), { type: 'start' })
    assert.equal(transition(state, { type: 'input', now: 20, circle: null }), state)
    state = transition(state, { type: 'input', now: 100, circle: 0 })
    const penalty = difficulties[difficulty].penalty
    assert.equal(state.penaltyPoints, penalty)
    state = transition(state, { type: 'red', now: 1000, circle: 1 })
    assert.equal(transition(state, { type: 'input', now: 1100, circle: null }), state)
    state = transition(state, { type: 'input', now: 1200, circle: 0 })
    assert.equal(state.phase, 'red')
    assert.equal(state.redOnset, 1000)
    assert.equal(state.penaltyPoints, penalty * 2)
    state = transition(state, { type: 'input', now: 1300.123456, circle: 1 })
    assert.equal(state.phase, 'round-result')
    assert.equal(state.rounds[0].reactionMs, 1300.123456 - 1000)
    assert.equal(transition(state, { type: 'input', now: 1500, circle: 1 }), state)
  }
})

test('five rounds, explicit interruption retry, restart and Return to title', () => {
  let state = transition(initialState('pieman'), { type: 'start' })
  for (let i = 0; i < 5; i++) {
    state = transition(state, { type: 'input', now: 0, circle: 0 })
    state = transition(state, { type: 'interrupt' })
    assert.equal(state.rounds.length, i)
    assert.equal(state.penaltyPoints, 0)
    assert.equal(transition(state, { type: 'input', now: 20, circle: 0 }), state)
    state = transition(state, { type: 'retry' })
    state = transition(state, { type: 'red', now: 1000, circle: 0 })
    state = transition(state, { type: 'input', now: 1360, circle: 0 })
    assert.equal(state.phase, i === 4 ? 'final' : 'round-result')
    if (i < 4) state = transition(state, { type: 'continue' })
  }
  assert.equal(finalScore(state.rounds), 45)
  assert.equal(averageReaction(state.rounds), 360)
  assert.deepEqual(transition(state, { type: 'menu' }), initialState('pieman'))
  assert.equal(transition(state, { type: 'start' }).rounds.length, 0)
  const negative = [{ reactionMs: 3000, awardTenths: -40, penaltyPoints: 2, targetCircle: 0 as const }]
  assert.equal(runningTenths(negative), -60)
  assert.equal(finalScore(negative), 0)
})
