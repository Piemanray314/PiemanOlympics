import assert from 'node:assert/strict'
import test from 'node:test'
import { counts, distance, initialState, lineOpacity, match, radius, score, spawn, transition } from './logic.ts'
import { difficulties } from '../shared/run.ts'

test('Position spawning enforces twenty radii spacing even with a degenerate RNG', () => {
  for (const area of [{ width: 1.5, height: 1 }, { width: 0.4, height: 1 }]) for (const difficulty of difficulties) {
    const points = spawn(counts[difficulty], area, () => 0)
    assert.equal(points.length, counts[difficulty])
    points.forEach((p, i) => points.slice(i + 1).forEach(q => assert.ok(distance(p, q) >= 20 * radius(area))))
  }
})
test('one-to-one matching minimizes total distance globally instead of taking the first nearest dot', () => {
  const pairs = match([{ x: 0.14, y: 0 }, { x: 0, y: 0 }], [{ x: 0, y: 0 }, { x: 0.3, y: 0 }], { width: 1, height: 1 })
  assert.deepEqual(pairs.map(p => p.target), [1, 0])
  assert.ok(Math.abs(pairs[0].d - 16) < 1e-12)
  assert.equal(lineOpacity(0), 1)
  assert.equal(lineOpacity(5), 1)
  assert.equal(lineOpacity(27.5), 0.5)
  assert.equal(lineOpacity(50), 0)
  assert.equal(lineOpacity(100), 0)
  for (const difficulty of difficulties) {
    assert.equal(score(75, difficulty, 1), 0)
    assert.equal(score(100, difficulty), 0)
  }
  assert.equal(score(0, 'normal'), 50)
  assert.equal(score(40, 'hard'), 25)
  assert.equal(score(50, 'pieman'), 37.5)
  assert.equal(score(80, 'hard'), 0)
  assert.equal(score(100, 'pieman'), 0)
  const extreme = match([{ x: 1e308, y: 0 }], [{ x: 0, y: 0 }], { width: 1e308, height: 1 })
  assert.equal(extreme.length, 1)
  assert.equal(score(extreme[0].d, 'normal'), 0)
})
test('Pieman hides dots at exactly five seconds, accepts only first seven guesses and requires explicit results continuation', () => {
  let state = transition({ ...initialState, difficulty: 'pieman' }, { type: 'start', now: 0, area: { width: 1, height: 1 } })
  state = transition(state, { type: 'tick', now: 5000 })
  assert.equal(state.stage, 'memorize')
  assert.equal(transition(state, { type: 'input', now: 5000, point: { x: 0.5, y: 0.5 } }).guesses.length, 0)
  state = transition(state, { type: 'recall', now: 5000 })
  state = transition(state, { type: 'input', now: 5001, point: { x: -1, y: 0 } })
  assert.equal(state.guesses.length, 0)
  for (const [i, point] of state.targets.entries()) state = transition(state, { type: 'input', now: 5010 + i, point })
  assert.equal(state.stage, 'reveal')
  assert.equal(state.phase, 'active')
  assert.equal(transition(state, { type: 'input', now: 5100, point: { x: 0.5, y: 0.5 } }).guesses.length, 7)
  assert.equal(transition(state, { type: 'continue', now: 5200 }).phase, 'final')
  const normal = transition(initialState, { type: 'start', now: 0, area: { width: 1, height: 1 } })
  assert.equal(transition(normal, { type: 'tick', now: 100000 }).stage, 'memorize')
})
