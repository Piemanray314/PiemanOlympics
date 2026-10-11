import assert from 'node:assert/strict'
import test from 'node:test'
import { circleAtPoint, executeSchedule, generateSchedule, type FrameClock } from './schedule.ts'
import type { Difficulty } from './logic.ts'

test('spawn ranges, intervals, enclosed radii, replacement sets, and exactly one red', () => {
  for (const mode of ['normal', 'hard', 'pieman'] as Difficulty[]) {
    for (const [width, height] of [[288, 440], [1072, 440], [420, 800]]) {
      for (let i = 0; i < 150; i++) {
        const schedule = generateSchedule(mode, width, height)
        const min = mode === 'normal' ? 2 : 1
        const max = mode === 'normal' ? 5 : mode === 'hard' ? 6 : 9
        assert.ok(schedule.spawns.length >= min && schedule.spawns.length <= max)
        let reds = 0
        schedule.spawns.forEach((spawn, index) => {
          assert.equal(spawn.circles.length, mode === 'pieman' ? 2 : 1)
          assert.ok(spawn.delayMs >= (mode === 'pieman' ? 500 : 1000) && spawn.delayMs <= 1000)
          for (const circle of spawn.circles) {
            assert.equal(circle.radius, height / 5)
            assert.ok(circle.x >= circle.radius && circle.x <= width - circle.radius)
            assert.ok(circle.y >= circle.radius && circle.y <= height - circle.radius)
            if (circle.color === 'red') { reds++; assert.equal(index, schedule.spawns.length - 1) }
            else if (mode === 'normal') assert.equal(circle.color, 'white')
          }
          if (mode === 'pieman') {
            const [a, b] = spawn.circles
            assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= a.radius + b.radius)
          }
        })
        assert.equal(reds, 1)
        assert.equal(schedule.spawns.at(-1)!.circles[schedule.targetCircle].color, 'red')
      }
    }
  }
})

test('bounded non-overlap fallback, endpoint counts and geometric hit testing', () => {
  assert.equal(generateSchedule('normal', 300, 440, () => 0).spawns.length, 2)
  assert.equal(generateSchedule('normal', 300, 440, () => 0.999999).spawns.length, 5)
  assert.equal(generateSchedule('hard', 300, 440, () => 0.999999).spawns.length, 6)
  const pair = generateSchedule('pieman', 300, 440, () => 0.999999)
  assert.equal(pair.spawns.length, 9)
  assert.equal(pair.targetCircle, 1)
  const circles = pair.spawns[0].circles
  assert.equal(circleAtPoint(circles[0].x, circles[0].y, circles), 0)
  assert.equal(circleAtPoint(circles[1].x, circles[1].y, circles), 1)
  assert.equal(circleAtPoint(0, 0, circles), null)
  assert.equal(circleAtPoint(NaN, 1, circles), null)
  assert.equal(circleAtPoint(100, 200, [
    { x: 100, y: 100, radius: 100, color: 'white' },
    { x: 100, y: 300, radius: 100, color: 'red' },
  ]), 1)
  assert.throws(() => generateSchedule('normal', 100, 440))
})

test('first spawn waits, delayed frames preserve intervals, red onset is actual paint, cancellation is safe', () => {
  let now = 0, nextId = 0
  const callbacks = new Map<number, (timestamp: number) => void>()
  const clock: FrameClock = { now: () => now, request: (cb) => { callbacks.set(++nextId, cb); return nextId }, cancel: (id) => { callbacks.delete(id) } }
  const paints: number[] = [], onsets: number[] = []
  const schedule = generateSchedule('normal', 300, 440, () => 0)
  function advance(time: number) {
    now = time
    const pending = [...callbacks.values()]
    callbacks.clear()
    pending.forEach((cb) => cb(now))
  }
  executeSchedule(schedule, clock, () => { paints.push(now); now += 0.25 }, (time) => onsets.push(time))
  advance(999)
  assert.deepEqual(paints, [0])
  advance(1400)
  advance(2400)
  assert.equal(onsets.length, 0)
  advance(2401)
  assert.deepEqual(onsets, [2401.25])
  assert.equal(callbacks.size, 0)
  const cancel = executeSchedule(schedule, clock, () => { }, (time) => onsets.push(time))
  const stale = [...callbacks.values()][0]
  cancel()
  now = 99999
  stale(now)
  assert.equal(onsets.length, 1)
  assert.equal(callbacks.size, 0)
})
