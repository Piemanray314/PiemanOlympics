import assert from 'node:assert/strict'
import test from 'node:test'
import { landscape, portrait } from '../shared/geometry.ts'
import { config, DURATION, initialState, score, transition, visibleTarget } from './logic.ts'

test('Speed Aim count, scale, spawn enclosure and cap-before-penalty in every mode', () => {
  for (const difficulty of ['normal','hard','pieman'] as const) for (const area of [landscape,portrait]) {
    const state = transition({ ...initialState, difficulty }, { type: 'start', now: 10, area, random: () => 0 })
    assert.equal(state.targets.length, config[difficulty].count)
    assert.ok(state.targets.every(c => c.radius === 1/6 && c.x >= c.radius && c.y >= c.radius))
    assert.equal(score(10000, 1, difficulty), config[difficulty].cap - 0.5)
    assert.equal(score(0, 2, difficulty), 0)
  }
})
test('hits replace one target, overlaps count once, misses penalize and outside clicks are ignored', () => {
  const state = transition(initialState, { type: 'start', now: 0, area: landscape, random: () => .5 })
  const hit = transition(state, { type: 'input', now: 0, point: state.targets[0], random: () => 0 })
  assert.equal(hit.hitCount, 1)
  assert.deepEqual(hit.targets.slice(1), state.targets.slice(1))
  assert.equal(transition(hit, { type: 'input', now: 0, point: {x: 0,y: 0} }).misses, 1)
  assert.equal(transition(hit, { type: 'input', now: 0, point: {x: -1,y: 0} }).misses, 0)
})
test('Pieman shrinks linearly and expired targets respawn without penalties; deadline/retry reset cleanly', () => {
  let state = transition({ ...initialState, difficulty: 'pieman' }, { type: 'start', now: 0, area: landscape, random: () => .5 })
  assert.equal(visibleTarget(state.targets[0], 500, 'pieman').radius, 1/12)
  state = transition(state, { type: 'tick', now: 2500, random: () => 0 })
  assert.equal(state.targets[0].born, 2000)
  assert.equal(state.misses, 0)
  assert.equal(transition(state, { type: 'input', now: DURATION, point: state.targets[0] }).hitCount, 0)
  state = transition(state, { type: 'invalidate' })
  assert.equal(state.phase, 'invalid')
  state = transition(state, { type: 'start', now: 4000, area: portrait })
  assert.equal(state.hitCount, 0)
  assert.equal(state.elapsedMs, 0)
})
