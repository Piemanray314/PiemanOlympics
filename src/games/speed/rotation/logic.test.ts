import assert from 'node:assert/strict'
import test from 'node:test'
import { angleDelta, clockwise, initialState, rotationsPerSecond, score, transition, unsafe, unsafeFraction } from './logic.ts'

function close(a: number, b: number) { assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`) }
function point(angle: number) { return { x: 200 + 100 * Math.cos(angle), y: 200 + 100 * Math.sin(angle) } }
test('Fractional rotations in either direction unwrap across the angle discontinuity', () => {
  for (const direction of [-1, 1]) {
    let state = transition(initialState, { type: 'start' })
    state = transition(state, { type: 'hold', now: 0, point: point(0), width: 400, height: 400 })
    for (let i = 1; i <= 50; i++) state = transition(state, { type: 'move', now: i * 10, point: point(i / 20 * Math.PI * direction) })
    close(state.rotations, 1.25)
    close(rotationsPerSecond(state), 2.5)
    close(state.penaltyMs, 0)
  }
  close(angleDelta({ x: 200, y: 200 }, point(1), 400, 400), 0)
})
test('Stationary red exposure is fractional time; segment crossings include circle and edges', () => {
  assert.equal(unsafe({ x: 200, y: 200 }, 400, 400), true)
  assert.equal(unsafe({ x: 0, y: 100 }, 400, 400), true)
  assert.equal(unsafe(point(0), 400, 400), false)
  close(unsafeFraction({ x: 100, y: 200 }, { x: 300, y: 200 }, 400, 400), 0.4)
  close(unsafeFraction({ x: 0, y: 100 }, { x: 40, y: 100 }, 400, 400), 0.5)
  let state = transition({ ...initialState, difficulty: 'hard' }, { type: 'start' })
  state = transition(state, { type: 'hold', now: 0, point: { x: 200, y: 200 }, width: 400, height: 400 })
  state = transition(state, { type: 'tick', now: 123.4 })
  close(state.penaltyMs, 123.4)
  assert.equal(score(10, state.penaltyMs, 'hard'), 8.8)
})
test('Pieman flips every two seconds and only counts travel in the required direction', () => {
  assert.equal(clockwise(1999), true)
  assert.equal(clockwise(2000), false)
  let state = transition({ ...initialState, difficulty: 'pieman' }, { type: 'start' })
  state = transition(state, { type: 'hold', now: 0, point: point(0), width: 400, height: 400 })
  state = transition(state, { type: 'move', now: 1000, point: point(Math.PI / 2) })
  close(state.rotations, 0.25)
  state = transition(state, { type: 'move', now: 2000, point: point(0) })
  close(state.rotations, 0.25)
  state = transition(state, { type: 'move', now: 3000, point: point(-Math.PI / 2) })
  close(state.rotations, 0.5)
})
test('Release/focus invalidates, frame drops invalidate even at deadline, valid finish and restart', () => {
  let state = transition(initialState, { type: 'start' })
  state = transition(state, { type: 'hold', now: 100, point: point(0), width: 400, height: 400 })
  assert.equal(transition(state, { type: 'invalidate', now: 200, reason: 'released' }).phase, 'invalid')
  assert.equal(transition(state, { type: 'invalidate', now: 11000, reason: 'frame gap', force: true }).phase, 'invalid')
  state = transition(state, { type: 'tick', now: 11000 })
  assert.equal(state.phase, 'final')
  assert.equal(state.elapsedMs, 10000)
  assert.strictEqual(transition(state, { type: 'move', now: 11001, point: point(2) }), state)
  assert.equal(transition(state, { type: 'start' }).rotations, 0)
})
test('Deadline clips angular movement and timestamps cannot regress', () => {
  let state = transition(initialState, { type: 'start' })
  state = transition(state, { type: 'hold', now: 0, point: point(0), width: 400, height: 400 })
  state = transition(state, { type: 'tick', now: 9000 })
  state = transition(state, { type: 'tick', now: 8999 })
  assert.equal(state.lastAt, 9000)
  state = transition(state, { type: 'move', now: 11000, point: point(Math.PI / 2) })
  close(state.rotations, 0.125)
})
test('Caps before penalties, fractional multipliers and zero floor', () => {
  assert.equal(score(3, 0, 'normal'), 1.8)
  assert.equal(score(3, 0, 'pieman'), 3.6)
  assert.equal(score(1000, 1000, 'hard'), 65)
  assert.equal(score(1000, 1000, 'pieman'), 95)
  assert.equal(score(1, 1000, 'pieman'), 0)
})

test('revised formulas and original version remain explicit', () => {
  assert.equal(score(3, 0, 'normal', 1), 2)
  assert.equal(score(3, 0, 'pieman', 1), 3.9)
  assert.equal(score(1000, 1000, 'hard', 1), 70)
})
