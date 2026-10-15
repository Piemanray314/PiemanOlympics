import assert from 'node:assert/strict'
import test from 'node:test'
import { initialState, config, outcome, score, spawnBalls, transition } from './logic.ts'
import { simulate } from './physics.ts'

const area = { width: 1.5, height: 1 }
test('approved soft/hard caps apply only to scoring shots and round to tenths', () => {
  for (const [mode, boundary, before, after, end] of [['normal', 16, 45, 48.3, 56], ['hard', 15, 70, 75.5, 65], ['pieman', 10, 90, 101, 35]] as const) {
    assert.equal(score(boundary - 1, mode), before)
    assert.equal(score(boundary, mode), config[mode].soft)
    assert.equal(score(boundary + 1, mode), after)
    assert.equal(score(end, mode), config[mode].cap)
    assert.equal(score(end + 10, mode), config[mode].cap)
  }
})
test('Normal one-red continuation differs from Hard/Pieman, both reds protect lives, and Pieman needs at least three cushions', () => {
  const one = { reds: [1], orangeHit: false, cushionsBeforeSecond: 0 }
  assert.deepEqual(outcome(one, 'normal', 3), { win: false, lives: 3, reason: null })
  for (const mode of ['hard', 'pieman'] as const) {
    assert.deepEqual(outcome(one, mode, 3), { win: false, lives: 2, reason: null })
    assert.deepEqual(outcome(one, mode, 1), { win: false, lives: 0, reason: 'lives' })
  }
  assert.deepEqual(outcome({ ...one, reds: [1, 2] }, 'pieman', 1), { win: false, lives: 1, reason: null })
  for (const cushionsBeforeSecond of [3, 4]) assert(outcome({ ...one, reds: [1, 2], cushionsBeforeSecond }, 'pieman', 1).win)
  for (const mode of ['normal', 'hard', 'pieman'] as const) {
    assert.deepEqual(outcome({ ...one, reds: [] }, mode, 3), { win: false, lives: 2, reason: null })
    assert.equal(outcome({ ...one, reds: [] }, mode, 1).reason, 'lives')
    assert.equal(outcome({ ...one, reds: [] }, mode, 3, 1).reason, 'miss')
    assert.deepEqual(outcome({ ...one, reds: [1, 2], orangeHit: true }, mode, 3), { win: false, lives: 2, reason: null })
    assert.equal(outcome({ ...one, orangeHit: true }, mode, 1).reason, 'lives')
    assert.equal(outcome({ ...one, orangeHit: true }, mode, 3, 1).reason, 'orange')
  }
})
test('starting layouts are enclosed, separated and safe under a constant RNG in both orientations', () => {
  for (const area of [{ width: 1.5, height: 1 }, { width: 1, height: 1.5 }]) {
    const balls = spawnBalls(area, () => 0.5)
    assert.equal(balls.length, 4)
    assert.deepEqual(balls[0], { x: area.width / 2, y: area.height / 2 })
    assert(balls.every((p, i) => p.x >= 0.125 && p.x <= area.width - 0.125 && p.y >= 0.125 && p.y <= area.height - 0.125 && balls.slice(i + 1).every(b => Math.hypot(p.x - b.x, p.y - b.y) >= 0.2)))
  }
})
test('shot transitions ignore stale/moving input, preserve stopped balls and finish missed/maximum runs once', () => {
  const initialBalls = [{ x: 0.64332, y: 0.629775 }, { x: 1.147414, y: 0.343254 }, { x: 0.943103, y: 0.427265 }, { x: 0.430412, y: 0.590468 }]
  const fresh = { ...transition(initialState, { type: 'start', now: 100, area }), balls: initialBalls, initialBalls }
  let s = transition(fresh, { type: 'shoot', now: 110, drag: { x: -0.350131, y: 0.40288 } })
  assert.equal(s.stage, 'moving')
  assert.equal(transition(s, { type: 'shoot', now: 120, drag: { x: 0.3, y: 0 } }), s)
  assert.equal(transition(s, { type: 'tick', now: 109 }), s)
  const end = s.simulation!.end
  s = transition(s, { type: 'tick', now: 3000 })
  assert.equal(s.wins, 1)
  assert.equal(s.phase, 'active')
  assert.deepEqual(s.balls, end)
  assert.equal(s.stage, 'aim')
  const cap = transition({ ...fresh, wins: 55 }, { type: 'shoot', now: 110, drag: { x: -0.350131, y: 0.40288 } })
  assert.equal(transition(cap, { type: 'tick', now: 3000 }).reason, 'cap')
  const miss = transition(transition(initialState, { type: 'start', now: 0, area }, () => 0.5), { type: 'shoot', now: 10, drag: { x: 0.01, y: 0 } })
  let final = transition(miss, { type: 'tick', now: 3000 })
  assert.equal(final.phase, 'active')
  assert.equal(final.lives, 2)
  for (const now of [3500, 6500]) {
    final = transition(final, { type: 'shoot', now, drag: { x: 0.001, y: 0 } })
    final = transition(final, { type: 'tick', now: now + 2500 })
  }
  assert.equal(final.phase, 'final')
  assert.equal(final.reason, 'lives')
  assert.equal(transition(final, { type: 'tick', now: 99999 }), final)
  assert.deepEqual(transition(final, { type: 'menu' }), initialState)
  assert.equal(transition(fresh, { type: 'invalidate' }).phase, 'invalid')
  const restarted = transition(final, { type: 'start', now: 4000, area })
  assert.equal(restarted.shots.length, 0)
  assert.equal(restarted.wins, 0)
  assert.equal(restarted.lives, 3)
  assert.equal(simulate(initialBalls, { x: -0.350131, y: 0.40288 }, area).reds.length, 2)
})
