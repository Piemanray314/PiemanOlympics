import assert from 'node:assert/strict'
import test from 'node:test'
import { landscape, portrait } from '../shared/geometry.ts'
import { config, DURATION, initialState, score, transition } from './logic.ts'

test('Precision uses one enclosed, correctly scaled target and approved caps/penalties', () => {
  for (const difficulty of ['normal','hard','pieman'] as const) for (const area of [landscape,portrait]) {
    const state = transition({ ...initialState, difficulty }, { type: 'start', now: 0, area, random: () => .5 })
    assert.equal(state.target.radius, config[difficulty].radius)
    assert.equal(score(1, 0, difficulty), config[difficulty].award)
    assert.equal(score(10000, 1, difficulty), config[difficulty].cap - config[difficulty].penalty)
    assert.equal(score(0, 1, difficulty), 0)
  }
})

test('Hard misses cost seven points; original records still use four', () => {
  assert.equal(score(10, 1, 'hard'), 23)
  assert.equal(score(10, 1, 'hard', 1), 26)
  assert.equal(score(100, 1, 'hard'), 73)
})
test('every in-area click moves the circle, hit or miss; outside and deadline inputs do not', () => {
  const state = transition(initialState, { type: 'start', now: 0, area: landscape, random: () => .5 })
  const hit = transition(state, { type: 'input', now: 20, point: state.target, random: () => 0 })
  assert.equal(hit.hitCount, 1)
  assert.notDeepEqual(hit.target, state.target)
  const miss = transition(hit, { type: 'input', now: 30, point: {x: .75,y: .5}, random: () => 1 })
  assert.equal(miss.misses, 1)
  assert.notDeepEqual(miss.target, hit.target)
  const outside = transition(miss, { type: 'input', now: 40, point: {x: -1,y: 0} })
  assert.equal(outside.misses, miss.misses)
  const final = transition(miss, { type: 'input', now: DURATION, point: miss.target })
  assert.equal(final.phase, 'final')
  assert.equal(final.hitCount, miss.hitCount)
  assert.equal(final.elapsedMs, DURATION)
  const invalid = transition(state, { type: 'invalidate' })
  assert.equal(invalid.phase, 'invalid')
  assert.equal(transition(invalid, { type: 'menu' }).phase, 'title')
})
