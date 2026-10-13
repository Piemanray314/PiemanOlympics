import assert from 'node:assert/strict'
import test from 'node:test'
import { fadingColor, initialState, roundScore, score, transition } from './logic.ts'
import { changeControl, createControls } from '../shared/controls.ts'

test('scores use unscaled OKLab distance, and fades choose the further neutral endpoint', () => {
  assert.equal(roundScore([255, 0, 0], [255, 0, 0], 'normal'), 15)
  assert.equal(roundScore([255, 0, 0], [255, 0, 0], 'hard'), 25)
  assert.equal(roundScore([255, 0, 0], [255, 0, 0], 'pieman'), 35)
  assert(roundScore([0, 0, 0], [255, 255, 255], 'normal') < 1e-80)
  assert(fadingColor([255, 255, 255], 1).every(c => Math.abs(c) < 1e-5))
  assert(fadingColor([0, 0, 0], 1).every(c => Math.abs(c - 255) < 1e-5))
  assert.equal(score(Array.from({ length: 5 }, () => ({ references: [[255, 0, 0] as const], asked: 0, initial: [0, 0, 0] as const, guess: [255, 0, 0] as const, edits: [], elapsedMs: 3000 })), 'normal'), 75)
})
test('memory/fade deadlines prevent early input; only one random side is requested', () => {
  let state = transition(initialState('hard'), { type: 'start', now: 0 }, () => 0.99)
  assert.equal(state.references.length, 2)
  assert.equal(state.asked, 1)
  assert.equal(transition(state, { type: 'submit', now: 2999, round: 0 }), state)
  state = transition(state, { type: 'tick', now: 3000 })
  assert.equal(state.stage, 'fade')
  assert.equal(transition(state, { type: 'submit', now: 3999, round: 0 }), state)
  state = transition(state, { type: 'tick', now: 4000 })
  assert.equal(state.stage, 'guess')
  state = transition(state, { type: 'submit', now: 4000, round: 0 })
  assert.equal(state.attempts.length, 1)
  assert.equal(transition(state, { type: 'submit', now: 8000, round: 0 }), state)
})
test('Pieman allows an entire drag then locks the paired slider across mode changes', () => {
  let state = transition(initialState('pieman'), { type: 'start', now: 0 }, () => 0.5)
  state = transition(state, { type: 'tick', now: 4000 })
  state = transition(state, { type: 'begin', index: 0, round: 0, now: 4001 })
  state = transition(state, { type: 'adjust', index: 0, value: 100, round: 0, now: 4002 })
  state = transition(state, { type: 'adjust', index: 0, value: 200, round: 0, now: 4003 })
  assert.equal(state.locks[0], false)
  assert.equal(state.controls.hsv[0], 200)
  assert.equal(transition(state, { type: 'toggle', round: 0, now: 4004 }), state)
  state = transition(state, { type: 'commit', index: 0, round: 0, now: 4004 })
  assert.equal(state.locks[0], true)
  state = transition(state, { type: 'toggle', round: 0, now: 4005 })
  assert.equal(state.controls.mode, 'rgb')
  assert.equal(transition(state, { type: 'begin', index: 0, round: 0, now: 4006 }), state)
  assert.equal(state.edits.length, 1)
})
test('HSV preserves hue and saturation through black and does not change RGB on toggle', () => {
  let controls = createControls([255, 0, 0])
  controls = changeControl(controls, 2, 0)
  controls = changeControl(controls, 0, 120)
  controls = changeControl(controls, 2, 1)
  assert.deepEqual(controls.rgb, [0, 255, 0])
})

test('a completed drag still consumes its slot when it returns to the starting value', () => {
  let state = transition(initialState('pieman'), { type: 'start', now: 0 }, () => 0.5)
  state = transition(state, { type: 'tick', now: 4000 })
  state = transition(state, { type: 'toggle', round: 0, now: 4001 })
  const original = state.controls.rgb[1]
  state = transition(state, { type: 'begin', index: 1, round: 0, now: 4002 })
  state = transition(state, { type: 'adjust', index: 1, value: 0, round: 0, now: 4003 })
  state = transition(state, { type: 'adjust', index: 1, value: original, round: 0, now: 4004 })
  state = transition(state, { type: 'commit', index: 1, round: 0, now: 4005 })
  assert.equal(state.locks[1], true)
  assert.equal(state.edits[0].value, original)
})
