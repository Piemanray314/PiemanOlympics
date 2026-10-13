import assert from 'node:assert/strict'
import test from 'node:test'
import { generateChallenge, initialState, roundScore, score, transition } from './logic.ts'
import { grayFor } from '../shared/colors.ts'

test('scores measure encoded sRGB gray distance with the exact three cutoffs', () => {
  for (const [mode, maximum, cutoff] of [['normal', 15, 80], ['hard', 25, 50], ['pieman', 32, 30]] as const) {
    const exact = { reference: [0, 0, 0] as const, lockedChannel: null, guess: 0, elapsedMs: 1 }
    assert.equal(roundScore(exact, mode), maximum)
    assert.equal(roundScore({ ...exact, guess: cutoff }, mode), 0)
    assert.equal(roundScore({ ...exact, guess: cutoff / 2 }, mode), maximum / 4)
    assert.equal(score(Array(5).fill(exact), mode), maximum * 5)
  }
})
test('Pieman rejection sampling always provides a solvable non-gray locked channel', () => {
  let seed = 314
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32 }
  for (let i = 0; i < 2000; i++) {
    const c = generateChallenge('pieman', random)
    assert(Math.abs(c.reference[c.lockedChannel!] - grayFor(c.reference)) >= 30)
    assert.equal(roundScore({ ...c, guess: c.reference, elapsedMs: 1 }, 'pieman'), 32)
  }
  assert(generateChallenge('pieman', () => 0).lockedChannel !== null)
})
test('locked RGB input and stale submits are ignored, and exactly five rounds finish', () => {
  let state = transition(initialState('pieman'), { type: 'start', now: 0 }, () => 0)
  assert.equal(transition(state, { type: 'adjust', index: state.lockedChannel!, value: 20, round: 0, now: 1 }), state)
  for (let round = 0; round < 5; round++) {
    state = transition(state, { type: 'submit', round, now: round + 1 }, () => 0)
    assert.equal(state.stage, 'review')
    if (round < 4) assert.equal(transition(state, { type: 'submit', round, now: round + 2 }), state)
    state = transition(state, { type: 'continue', round, now: round + 1 }, () => 0)
  }
  assert.equal(state.phase, 'final')
  assert.equal(state.attempts.length, 5)
})

test('reviews freeze input and elapsed guessing time until explicitly continued', () => {
  let state = transition(initialState(), { type: 'start', now: 0 }, () => 0)
  state = transition(state, { type: 'gray', value: 40, round: 0, now: 500 })
  state = transition(state, { type: 'submit', round: 0, now: 1000 })
  const frozen = state
  for (const action of [{ type: 'tick', now: 5000 }, { type: 'gray', round: 1, value: 255, now: 5000 }, { type: 'submit', round: 1, now: 5000 }] as const) assert.equal(transition(state, action), frozen)
  assert.equal(state.attempts[0].guess, 40)
  assert.equal(state.attempts[0].elapsedMs, 1000)
  state = transition(state, { type: 'continue', round: 0, now: 5000 }, () => 0)
  assert.equal(state.stage, 'guess')
  assert.equal(state.attempts[0].reviewMs, 4000)
  assert.equal(state.roundStartedAt, 5000)
  assert.equal(transition(state, { type: 'continue', round: 0, now: 5001 }), state)
  assert.equal(transition(state, { type: 'menu' }).attempts.length, 0)
})
