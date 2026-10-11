import assert from 'node:assert/strict'
import test from 'node:test'
import { distractorColors, executeSchedule, generateSchedule, type FrameClock, type SurfaceColor } from './schedule.ts'
import type { Difficulty } from './logic.ts'

function seeded(seed: number) {
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32 }
}
test('generated schedules obey timing, partition counts, ordering, spacing, and color changes', () => {
  for (const mode of ['normal', 'hard', 'pieman'] as Difficulty[]) {
    const random = seeded(77)
    for (let i = 0; i < 500; i++) {
      const schedule = generateSchedule(mode, random)
      const x = schedule.redMs / 1000
      assert.ok(x >= (mode === 'normal' ? 1.5 : mode === 'pieman' ? 0.5 : 1) && x <= (mode === 'pieman' ? 8 : 6))
      assert.ok(schedule.distractors.length <= (mode === 'normal' ? 0 : mode === 'hard' ? Math.floor((x + 1) / 2) : Math.floor(x)))
      let previousColor: SurfaceColor = 'blue'
      let previousTime = -Infinity
      for (const change of schedule.distractors) {
        assert.ok(change.atMs >= 0 && change.atMs < schedule.redMs)
        assert.ok(change.atMs >= previousTime)
        if (mode === 'hard') {
          assert.ok(change.atMs - (previousTime === -Infinity ? 0 : previousTime) >= 500)
          assert.ok(schedule.redMs - change.atMs >= 500)
        }
        assert.ok(distractorColors.includes(change.color as typeof distractorColors[number]))
        assert.notEqual(change.color, previousColor)
        previousColor = change.color
        previousTime = change.atMs
      }
    }
  }
})
test('red deadline selected first, zero partitions allowed, Pieman allows close partitions', () => {
  assert.equal(generateSchedule('normal', () => 0).redMs, 1500)
  assert.equal(generateSchedule('hard', () => 0).redMs, 1000)
  assert.equal(generateSchedule('pieman', () => 0).redMs, 500)
  assert.equal(generateSchedule('hard', () => 0).distractors.length, 0)
  const samples = [0.2, 0.99, 0.5, 0.51, 0.1, 0.2]
  const schedule = generateSchedule('pieman', () => samples.shift() ?? 0)
  assert.equal(schedule.redMs, 2000)
  assert.equal(schedule.distractors.length, 2)
  assert.equal(schedule.distractors[1].atMs - schedule.distractors[0].atMs, 20)
})
test('Hard discards invalid partition sets without changing red or N', () => {
  const samples = [0.6, 0.9, 0.3, 0.31, 0.1, 0.9, 0.2, 0.8, 0, 0]
  const schedule = generateSchedule('hard', () => samples.shift() ?? 0)
  assert.equal(schedule.redMs, 4000)
  assert.deepEqual(schedule.distractors.map((d) => d.atMs), [800, 3200])
})
test('Hard edge-boundary sampling terminates and separates start and red', () => {
  let calls = 0
  const schedule = generateSchedule('hard', () => ++calls === 1 ? 0 : 0.999)
  assert.equal(schedule.redMs, 1000)
  assert.deepEqual(schedule.distractors.map((d) => d.atMs), [500])
  assert.equal(schedule.minVisibleGapMs, 500)
})
test('Hard avoids quick visible changes under delayed frames without moving red', () => {
  let time = 0
  let pending: (() => void) | undefined
  const paints: { time: number; color: SurfaceColor }[] = []
  const clock: FrameClock = { now: () => time, request: (cb) => { pending = () => cb(time); return 1 }, cancel: () => { pending = undefined } }
  function step(now: number) { time = now; const callback = pending; pending = undefined; callback?.() }
  executeSchedule({ redMs: 1700, minVisibleGapMs: 500, distractors: [{ atMs: 500, color: 'white' }, { atMs: 1100, color: 'pink' }] }, clock,
    (color) => paints.push({ time, color }), () => { })
  for (const now of [550, 1100, 1700]) { time = now; const callback = pending; pending = undefined; callback?.() }
  assert.deepEqual(paints, [{ time: 0, color: 'blue' }, { time: 550, color: 'white' }, { time: 1100, color: 'pink' }, { time: 1700, color: 'red' }])
  assert.equal(pending, undefined)
  // A stale distractor less than 500ms before red is skipped, never delaying red.
  time = 0
  const latePaints: SurfaceColor[] = []
  executeSchedule({ redMs: 1000, minVisibleGapMs: 500, distractors: [{ atMs: 500, color: 'white' }] }, clock,
    (color) => latePaints.push(color), () => { })
  step(600)
  step(1000)
  assert.deepEqual(latePaints, ['blue', 'red'])
})
test('frame scheduler respects fixed deadline, delayed onset, and cancellation', () => {
  let time = 0, id = 0
  const callbacks = new Map<number, (timestamp: number) => void>()
  const clock: FrameClock = { now: () => time, request: (cb) => { callbacks.set(++id, cb); return id }, cancel: (n) => { callbacks.delete(n) } }
  const paints: SurfaceColor[] = []
  const onsets: number[] = []
  function advance(to: number) {
    time = to
    const pending = [...callbacks.values()]
    callbacks.clear()
    for (const callback of pending) callback(time)
  }
  const schedule = { redMs: 1000, distractors: [{ atMs: 500, color: 'white' as const }, { atMs: 999, color: 'pink' as const }] }
  const cancel = executeSchedule(schedule, clock, (color) => paints.push(color), (now) => onsets.push(now))
  advance(500)
  assert.deepEqual(paints, ['blue', 'white'])
  advance(1050)
  assert.deepEqual(paints, ['blue', 'white', 'red'])
  assert.deepEqual(onsets, [1050])
  assert.equal(callbacks.size, 0)
  cancel()
  const stop = executeSchedule(schedule, clock, (color) => paints.push(color), (now) => onsets.push(now))
  const stale = [...callbacks.values()][0]
  stop()
  time = 3000
  stale(time)
  assert.deepEqual(onsets, [1050])
  assert.equal(callbacks.size, 0)
})
