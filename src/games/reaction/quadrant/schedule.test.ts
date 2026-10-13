import assert from 'node:assert/strict'
import test from 'node:test'
import { blueQuadrant, distractorColors, executeSchedule, generateSchedule, type FrameClock, type QuadrantColors } from './schedule.ts'
import type { Difficulty, Quadrant } from './logic.ts'

function seeded(seed: number) {
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32 }
}

test('all modes produce one random red quadrant; distracting colors are distinct and non-red', () => {
  for (const mode of ['normal', 'hard', 'pieman'] as Difficulty[]) {
    const random = seeded(99)
    const targets = new Set<Quadrant>()
    for (let i = 0; i < 1000; i++) {
      const schedule = generateSchedule(mode, random)
      const seconds = schedule.redMs / 1000
      assert.ok(seconds >= (mode === 'normal' ? 1.5 : mode === 'hard' ? 1 : 0.5) && seconds <= (mode === 'pieman' ? 8 : 6))
      assert.equal(schedule.redColors.filter((color) => color === 'red').length, 1)
      assert.equal(schedule.redColors[schedule.targetQuadrant], 'red')
      targets.add(schedule.targetQuadrant)
      if (mode === 'normal') assert.equal(schedule.redColors.filter((color) => color === 'blue').length, 3)
      else assert.equal(new Set(schedule.redColors).size, 4)
      if (mode !== 'pieman') assert.equal(schedule.distractors.length, 0)
      else assert.ok(schedule.distractors.length <= Math.floor((seconds + 1) / 2))
      let previousTime = 0
      for (const change of schedule.distractors) {
        assert.equal(new Set(change.colors).size, 4)
        for (const color of change.colors) assert.ok(distractorColors.some((allowed) => allowed === color))
        assert.ok(change.atMs - previousTime >= 500)
        assert.ok(schedule.redMs - change.atMs >= 500)
        previousTime = change.atMs
      }
    }
    assert.equal(targets.size, 4)
  }
})

test('minimum waits, zero changes, invalid set rerolls, and bounded boundary fallback', () => {
  assert.equal(generateSchedule('normal', () => 0).redMs, 1500)
  assert.equal(generateSchedule('hard', () => 0).redMs, 1000)
  assert.equal(generateSchedule('pieman', () => 0).redMs, 500)
  assert.equal(generateSchedule('pieman', () => 0).distractors.length, 0)
  const samples = [(4 - 0.5) / 7.5, 0.9, 0.3, 0.31, 0.1, 0.9, 0.2, 0.8]
  const schedule = generateSchedule('pieman', () => samples.shift() ?? 0)
  assert.equal(schedule.redMs, 4000)
  assert.deepEqual(schedule.distractors.map((change) => change.atMs), [800, 3200])
  let calls = 0
  const edge = generateSchedule('pieman', () => ++calls === 1 ? 0.5 / 7.5 : 0.999)
  assert.equal(edge.redMs, 1000)
  assert.deepEqual(edge.distractors.map((change) => change.atMs), [500])
})

test('frame execution keeps 500ms visible gaps, skips late colors, and times actual red onset', () => {
  let time = 0, frame = 0
  const callbacks = new Map<number, (now: number) => void>()
  const clock: FrameClock = { now: () => time, request: (cb) => { callbacks.set(++frame, cb); return frame }, cancel: (id) => { callbacks.delete(id) } }
  const fake: QuadrantColors = ['white', 'pink', 'lime', 'yellow']
  const red: QuadrantColors = ['red', 'white', 'pink', 'lime']
  const paints: { time: number; colors: QuadrantColors }[] = []
  const onsets: number[] = []
  function advance(now: number) {
    time = now
    const pending = [...callbacks.values()]
    callbacks.clear()
    for (const callback of pending) callback(now)
  }
  executeSchedule({ redMs: 2000, targetQuadrant: 0, redColors: red, distractors: [{ atMs: 500, colors: fake }, { atMs: 1000, colors: fake }] }, clock,
    (colors) => paints.push({ time, colors }), (now, quadrant) => { assert.equal(quadrant, 0); onsets.push(now) })
  advance(700)
  advance(1100)
  assert.equal(paints.length, 2)
  advance(1200)
  advance(2050)
  assert.deepEqual(paints.map((p) => p.time), [0, 700, 1200, 2050])
  assert.deepEqual(onsets, [2050])
  assert.deepEqual(paints[0].colors, blueQuadrant)
  assert.equal(callbacks.size, 0)
  time = 0
  const late: QuadrantColors[] = []
  executeSchedule({ redMs: 1000, targetQuadrant: 0, redColors: red, distractors: [{ atMs: 500, colors: fake }] }, clock, (colors) => late.push(colors), () => { })
  advance(600)
  advance(1000)
  assert.deepEqual(late, [blueQuadrant, red])
  const cancel = executeSchedule({ redMs: 500, targetQuadrant: 0, redColors: red, distractors: [] }, clock, () => { }, (now) => onsets.push(now))
  const stale = [...callbacks.values()][0]
  cancel()
  time = 5000
  stale(time)
  assert.deepEqual(onsets, [2050])
  assert.equal(callbacks.size, 0)
})
