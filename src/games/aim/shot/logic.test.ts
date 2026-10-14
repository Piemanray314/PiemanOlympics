import assert from 'node:assert/strict'
import test from 'node:test'
import { landscape, portrait } from '../shared/geometry.ts'
import { awards, BALL_RADIUS, clampDrag, initialState, motion, score, shotPoints, spawnGoal, trace, transition } from './logic.ts'
import type { Shot } from './logic.ts'

const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-8, `${a} != ${b}`)
test('full horizontal/vertical charge makes four bounces and returns to center in either orientation', () => {
  for (const area of [landscape, portrait]) {
    const start = { x: area.width / 2, y: area.height / 2 }
    const drag = area.width > area.height ? { x: 0.75, y: 0 } : { x: 0, y: 0.75 }
    const end = trace(start, drag, area)
    near(end.point.x, start.x)
    near(end.point.y, start.y)
    assert.deepEqual(end.walls, area.width > area.height ? ['left', 'right', 'left', 'right'] : ['top', 'bottom', 'top', 'bottom'])
    const span = Math.max(area.width, area.height) - 2 * BALL_RADIUS
    near(motion(drag, area).speed ** 2 / (2 * motion(drag, area).deceleration), span * 4)
    const half = { x: drag.x / 2, y: drag.y / 2 }
    near(motion(half, area).speed, motion(drag, area).speed / 2)
    assert.deepEqual(trace(start, clampDrag({ x: drag.x * 2, y: drag.y * 2 }, area), area), end)
  }
})
test('reflection encloses the ball and delayed animation has the exact same final outcome', () => {
  const start = { x: 0.75, y: 0.5 }
  for (const drag of [{ x: 0.6, y: 0.3 }, { x: -0.5, y: 0.2 }, { x: 0, y: 0 }]) {
    const end = trace(start, drag, landscape)
    assert.deepEqual(trace(start, drag, landscape, 999999), end)
    for (let t = 0; t <= 2000; t += 10) {
      const { point } = trace(start, drag, landscape, t)
      assert(point.x >= BALL_RADIUS - 1e-8 && point.x <= 1.5 - BALL_RADIUS + 1e-8)
      assert(point.y >= BALL_RADIUS - 1e-8 && point.y <= 1 - BALL_RADIUS + 1e-8)
    }
  }
  const edge = trace(start, { x: 0.75 * Math.sqrt(1 / 8), y: 0 }, landscape)
  assert(edge.point.x >= BALL_RADIUS)
  near(edge.point.x, BALL_RADIUS)
})
test('goals respect margins/separation even with a pathological RNG and scoring clamps distant shots', () => {
  for (const area of [landscape, portrait]) for (const ball of [{ x: area.width / 2, y: area.height / 2 }, { x: BALL_RADIUS, y: BALL_RADIUS }]) {
    const goal = spawnGoal(ball, area, () => 0.5)
    assert(goal.x >= 0.125 && goal.x <= area.width - 0.125 && goal.y >= 0.125 && goal.y <= area.height - 0.125)
    assert(Math.hypot(goal.x - ball.x, goal.y - ball.y) >= 0.5)
  }
  const shot: Shot = { start: { x: 0.75, y: 0.5 }, goal: { x: 0.25, y: 0.5 }, stop: { x: 0.25, y: 0.5 }, drag: { x: 0.1, y: 0 }, walls: [], flightMs: 100 }
  assert.equal(shotPoints(shot, 'normal'), 10)
  assert.equal(shotPoints({ ...shot, stop: { x: 0.5, y: 0.5 } }, 'normal'), 2.5)
  assert.equal(shotPoints({ ...shot, stop: { x: 1.5, y: 0.5 } }, 'normal'), 0)
  assert.equal(shotPoints(shot, 'hard'), 0)
  assert.equal(shotPoints({ ...shot, walls: ['left'] }, 'hard'), 12)
  assert.equal(shotPoints({ ...shot, walls: ['left', 'right', 'left'] }, 'pieman'), 0)
  assert.equal(shotPoints({ ...shot, walls: ['left', 'right', 'top'] }, 'pieman'), 15)
  for (const mode of ['normal', 'hard', 'pieman'] as const) assert.equal(score(Array.from({ length: 8 }, () => ({ ...shot, walls: ['left', 'top', 'right'] as Shot['walls'] })), mode), awards[mode] * 8)
})
test('eight shots finish once, retain ball position, ignore moving input and discard resize/canceled runs', () => {
  let s = transition(initialState, { type: 'start', now: 0, area: landscape }, () => 0.5)
  assert.deepEqual(s.ball, { x: 0.75, y: 0.5 })
  assert.equal(transition(s, { type: 'shoot', drag: { x: 0, y: 0 }, now: 1 }).stage, 'aim')
  for (let i = 0; i < 8; i++) {
    const start = s.ball
    s = transition(s, { type: 'shoot', drag: { x: 0.3, y: -0.2 }, now: i * 3000 + 1 })
    assert.equal(transition(s, { type: 'shoot', drag: { x: 0.3, y: 0 }, now: i * 3000 + 2 }), s)
    assert.deepEqual(s.moving!.start, start)
    s = transition(s, { type: 'tick', now: i * 3000 + 2500 }, () => 0.5)
    assert.deepEqual(s.ball, s.shots.at(-1)!.stop)
  }
  assert.equal(s.phase, 'final')
  assert.equal(transition(s, { type: 'tick', now: 99999 }), s)
  assert.deepEqual(transition(s, { type: 'menu' }), initialState)
  const fresh = transition(s, { type: 'start', now: 100000, area: portrait })
  assert.equal(fresh.shots.length, 0)
  assert.equal(transition(fresh, { type: 'invalidate' }).phase, 'invalid')
})
