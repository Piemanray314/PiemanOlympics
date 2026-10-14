import assert from 'node:assert/strict'
import test from 'node:test'
import { ballRadius, collide, guideEnd, positionsAt, simulate } from './physics.ts'
import { spawnBalls } from './logic.ts'
import { motion } from '../shared/shotControl.ts'

const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-7, `${a} != ${b}`)
const area = { width: 1.5, height: 1 }
test('Advanced doubles only its radius and completes elastic motion after orange contact', () => {
  assert.equal(ballRadius(1), 0.025)
  assert.equal(ballRadius(), 0.05)
  const balls = [{ x: 0.6, y: 0.5 }, { x: 0.3, y: 0.8 }, { x: 1.2, y: 0.2 }, { x: 0.8, y: 0.5 }]
  const historical = simulate(balls, { x: -0.25, y: 0 }, area, 1)
  const current = simulate(balls, { x: -0.25, y: 0 }, area)
  assert(current.orangeHit)
  near(current.end[0].x, 0.7)
  assert(current.flightMs > historical.flightMs)
  assert(current.end[3].x > balls[3].x)
})
test('guide follows opposite pullback to the first ball or enclosed wall in both orientations', () => {
  const balls = [{ x: 0.6, y: 0.5 }, { x: 0.9, y: 0.5 }, { x: 1.2, y: 0.5 }, { x: 0.3, y: 0.8 }]
  assert.equal(guideEnd(balls, null, area), null)
  assert.equal(guideEnd(balls, { x: 0, y: 0 }, area), null)
  near(guideEnd(balls, { x: -0.25, y: 0 }, area)!.x, 0.8)
  near(guideEnd(balls, { x: 0.25, y: 0 }, area)!.x, 0.05)
  near(guideEnd(balls, { x: 0, y: 0.25 }, area)!.y, 0.05)
  near(guideEnd(balls, { x: -0.001, y: 0 }, area)!.x, 0.8)
  const portrait = balls.map(p => ({ x: p.y, y: p.x }))
  near(guideEnd(portrait, { x: 0, y: -0.25 }, { width: 1, height: 1.5 })!.y, 0.8)
  const glancing = [...balls]
  glancing[1] = { x: 0.9, y: 0.56 }
  near(guideEnd(glancing, { x: -0.25, y: 0 }, area)!.x, 0.82)
  const tangent = [...balls]
  tangent[1] = { x: 0.9, y: 0.6 }
  near(guideEnd(tangent, { x: -0.25, y: 0 }, area)!.x, 0.9)
})
test('equal-mass head-on and glancing elastic collisions conserve momentum and kinetic energy without spin', () => {
  const [white, red] = collide({ x: 0, y: 0 }, { x: 0.05, y: 0 }, { x: 5, y: 0 }, { x: 0, y: 0 })
  assert.deepEqual(white, { x: 0, y: 0 })
  assert.deepEqual(red, { x: 5, y: 0 })
  const a = { x: 2, y: 1 }
  const b = { x: -1, y: 0.5 }
  const [nextA, nextB] = collide({ x: 0, y: 0 }, { x: 0.04, y: 0.03 }, a, b)
  near(nextA.x + nextB.x, a.x + b.x)
  near(nextA.y + nextB.y, a.y + b.y)
  near(nextA.x ** 2 + nextA.y ** 2 + nextB.x ** 2 + nextB.y ** 2, a.x ** 2 + a.y ** 2 + b.x ** 2 + b.y ** 2)
})
test('version 1 fast shots cannot tunnel through a ball, red-to-red hits do not count and orange contact by white ends immediately', () => {
  const balls = [{ x: 0.6, y: 0.5 }, { x: 0.8, y: 0.5 }, { x: 1, y: 0.5 }, { x: 0.3, y: 0.8 }]
  const result = simulate(balls, { x: -0.25, y: 0 }, area, 1)
  assert.deepEqual(result.reds, [1])
  assert(result.end[2].x > balls[2].x)
  near(result.end[0].x, 0.75)
  const orange = simulate([balls[0], balls[3], { x: 1.2, y: 0.2 }, balls[1]], { x: -0.75, y: 0 }, area, 1)
  assert(orange.orangeHit)
  near(orange.end[0].x, 0.75)
  assert(orange.flightMs < 100)
})
test('both distinct reds can be hit without orange and frame sampling reproduces the same fixed trajectory', () => {
  const start = [{ x: 0.6, y: 0.5 }, { x: 0.9, y: 0.53 }, { x: 1.076, y: 0.212 }, { x: 0.3, y: 0.8 }]
  const result = simulate(start, { x: -0.5, y: 0 }, area, 1)
  assert.deepEqual(result.reds, [1, 2])
  assert(!result.orangeHit)
  assert.equal(result.cushionsBeforeSecond, 0)
  assert.deepEqual(positionsAt(result, 999, motion({ x: -0.5, y: 0 }, area).deceleration), result.end)
  for (let t = 0; t < result.flightMs; t += 5) {
    const points = positionsAt(result, t / 1000, motion({ x: -0.5, y: 0 }, area).deceleration)
    assert(points.every(p => p.x >= 0.025 - 1e-7 && p.x <= 1.475 + 1e-7 && p.y >= 0.025 - 1e-7 && p.y <= 0.975 + 1e-7))
    assert(points.every((p, i) => points.slice(i + 1).every(b => Math.hypot(p.x - b.x, p.y - b.y) >= 0.05 - 1e-7)))
  }
})
test('seeded layouts exercise repeated contacts, rails and qualifying three-cushion shots without unresolved contacts', () => {
  let seed = 314
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32 }
  let qualifying = 0
  for (let i = 0; i < 300; i++) {
    const balls = spawnBalls(area, random)
    const drag = { x: random() * 1.5 - 0.75, y: random() * 1.5 - 0.75 }
    const result = simulate(balls, drag, area)
    assert(result.end.every(p => Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0.05 - 1e-7 && p.x <= 1.45 + 1e-7 && p.y >= 0.05 - 1e-7 && p.y <= 0.95 + 1e-7))
    assert(result.flightMs <= 2000 + 1e-5)
    assert(new Set(result.reds).size === result.reds.length)
    if (!result.orangeHit && result.reds.length === 2 && result.cushionsBeforeSecond >= 3) qualifying++
  }
  assert(qualifying > 0)
})
