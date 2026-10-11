import assert from 'node:assert/strict'
import test from 'node:test'
import { averageError, duration, hitWindow, noteCount, initialState, maxPoints, noteAward, notePosition, schedule, score, transition } from './logic.ts'

test('Basic schedules ten / fifteen dots, starting immediately, with each approved spacing', () => {
  for (const mode of ['normal', 'hard', 'pieman'] as const) {
    for (const random of [() => 0, () => 0.5, () => 1]) {
      const times = schedule(mode, random)
      assert.equal(times.length, noteCount(mode))
      assert.equal(times[0], 0)
      for (let i = 1; i < times.length; i++) {
        const gap = times[i] - times[i - 1]
        assert.ok(mode === 'normal' ? gap === 750 : mode === 'hard' ? [500, 1000].includes(gap) : gap >= 200 && gap <= 1000)
      }
    }
  }
  assert.equal(notePosition(0, 0), 1)
  assert.equal(notePosition(0, 1600), 0.19999999999999996)
  assert.equal(notePosition(0, 2000), 0)
})
test('Basic scores absolute error without early/late inflation, rounds only the total, and averages hits', () => {
  for (const mode of ['normal', 'hard', 'pieman'] as const) {
    assert.equal(score(Array(noteCount(mode)).fill(0), mode), maxPoints[mode])
    assert.equal(noteAward(-100, mode), noteAward(100, mode))
    assert.equal(noteAward(200, mode), 0)
    assert.equal(noteAward(201, mode), 0)
  }
  assert.equal(score([13, -13], 'normal'), 17.5)
  assert.equal(averageError([null, -13, 59]), 36)
  assert.equal(averageError([null]), null)
})
test('Basic ignores empty input, judges the leftmost eligible dot once, and finishes after its deadline', () => {
  let s = transition(initialState, { type: 'start', now: 100 })
  s = transition(s, { type: 'input', now: 200 })
  assert.equal(s.hits.filter(x => x !== null).length, 0)
  s = transition(s, { type: 'input', now: 1687 })
  assert.equal(s.hits[0], -13)
  assert.equal(s.lastError, -13)
  assert.equal(transition(s, { type: 'input', now: 1687 }).hits.filter(x => x !== null).length, 1)
  s = transition(s, { type: 'tick', now: 100 + duration(s.spawns) + 1 })
  assert.equal(s.phase, 'final')
  assert.ok(s.judged.every(Boolean))
  assert.equal(transition(s, { type: 'input', now: 100000 }), s)
  const overlap = { ...transition(initialState, { type: 'start', now: 0 }), spawns: [0, 50, 100, ...Array(7).fill(10000)] }
  assert.equal(transition(overlap, { type: 'input', now: 1600 }).hits[0], 0)
})
test('Basic interruption discards the run and only explicit retry regenerates it', () => {
  const running = transition(initialState, { type: 'start', now: 0 })
  const interrupted = transition(running, { type: 'interrupt' })
  assert.equal(interrupted.phase, 'interrupted')
  assert.equal(transition(interrupted, { type: 'tick', now: 9999 }), interrupted)
  const retry = transition(interrupted, { type: 'retry', now: 10000 })
  assert.equal(retry.startedAt, 10000)
  assert.ok(retry.hits.every(x => x === null))
  assert.equal(transition(running, { type: 'difficulty', difficulty: 'hard' }), running)
  assert.equal(transition(retry, { type: 'menu' }).phase, 'title')
})

test('Basic mode windows judge inclusive edges and finish after the last window', () => {
  for (const mode of ['normal', 'hard', 'pieman'] as const) {
    const window = hitWindow(mode)
    assert.equal(noteAward(window / 2, mode), (mode === 'hard' ? 12 : 10) / 4)
    for (const sign of [-1, 1]) {
      const initial = transition({ ...initialState, difficulty: mode }, { type: 'start', now: 0, random: () => 1 })
      assert.equal(transition(initial, { type: 'input', now: 1600 + sign * window }).hits[0], sign * window)
      assert.equal(transition(initial, { type: 'input', now: 1600 + sign * (window + 1) }).hits[0], null)
      const end = duration(initial.spawns, mode)
      assert.equal(transition(initial, { type: 'tick', now: end }).phase, 'active')
      const final = transition(initial, { type: 'tick', now: end + 1 })
      assert.equal(final.phase, 'final')
      assert.equal(final.hits.length, noteCount(mode))
    }
  }
})
test('Basic retains original ten-dot scoring and Pieman spacing', () => {
  assert.equal(noteCount('pieman', 1), 10)
  assert.equal(noteAward(100, 'pieman', 1), 3.75)
  assert.equal(noteAward(100, 'hard', 1), 3)
  assert.equal(score(Array(10).fill(0), 'pieman', 1), 150)
  assert.equal(schedule('pieman', () => 0, 1)[1], 500)
  assert.equal(schedule('pieman', () => 0)[14], 2800)
})
