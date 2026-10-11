import assert from 'node:assert/strict'
import test from 'node:test'
import { averageError, beatVolume, chooseBpm, cue, initialState, interval, intervalErrors, maxPoints, score, testStart, transition } from './logic.ts'

test('Metronome chooses inclusive integer BPMs and the approved measure countdowns', () => {
  assert.equal(chooseBpm('normal', () => 0), 100)
  assert.equal(chooseBpm('normal', () => 1), 150)
  assert.equal(chooseBpm('hard', () => 0), 150)
  assert.equal(chooseBpm('pieman', () => 1), 200)
  const dt = interval(120)
  assert.equal(cue(0, 120, 'normal'), 'Internalize the Rhythm…')
  assert.equal(cue(8 * dt, 120, 'normal'), 'Get Ready…')
  for (let i = 0; i < 4; i++) assert.equal(cue((12 + i) * dt, 120, 'normal'), ['3', '2', '1', 'Go!'][i])
  assert.equal(cue(0, 180, 'hard'), 'Get Ready…')
  assert.equal(testStart(180, 'hard'), 8 * interval(180))
})
test('Metronome uses nineteen absolute interval errors; opposing errors cannot cancel', () => {
  assert.deepEqual(intervalErrors([0, 450, 1000], 120), [-50, 50])
  assert.equal(averageError([0, 450, 1000], 120), 50)
  assert.equal(score([0, 450, 1000], 120, 'normal'), 0)
  assert.equal(score([0, 450, 1000], 120, 'hard'), 0)
  assert.equal(score([0, 450, 1000], 120, 'pieman'), 0)
  for (const mode of ['normal', 'hard', 'pieman'] as const) {
    assert.equal(score(Array.from({ length: 20 }, (_, i) => i * 500), 120, mode), maxPoints[mode])
    assert.equal(score([0, 10000], 120, mode), 0)
  }
})
test('Pieman fades from measure two to the end of measure three, leaving sixteen mute test beats', () => {
  assert.equal(beatVolume(4, 'pieman'), 0.4)
  assert.equal(beatVolume(8, 'pieman'), 0.2)
  assert.equal(beatVolume(12, 'pieman'), 0)
  assert.equal(Array.from({ length: 20 }, (_, i) => beatVolume(i + 8, 'pieman')).filter(v => v === 0).length, 16)
})
test('Metronome warm-up taps pulse without counting; first tested tap has no error, and twenty finish', () => {
  let s = transition(initialState, { type: 'prepare' })
  s = transition(s, { type: 'begin', bpm: 120, now: 1000 })
  s = transition(s, { type: 'input', now: 1200 })
  assert.equal(s.clicks.length, 0)
  assert.equal(s.pulseAt, 200)
  const first = 1000 + testStart(120, 'normal')
  s = transition(s, { type: 'input', now: first })
  assert.equal(s.lastError, null)
  for (let i = 1; i < 20; i++) s = transition(s, { type: 'input', now: first + i * 500 })
  assert.equal(s.phase, 'final')
  assert.equal(s.lastError, 0)
  assert.equal(score(s.clicks, 120, 'normal'), 60)
  assert.equal(transition(s, { type: 'input', now: 999999 }), s)
})
test('Metronome interruption cancels preparation/run; stale begin cannot resume, retry starts fresh', () => {
  const preparing = transition(initialState, { type: 'prepare' })
  const interrupted = transition(preparing, { type: 'interrupt' })
  assert.equal(transition(interrupted, { type: 'begin', now: 1000, bpm: 120 }), interrupted)
  const retry = transition(interrupted, { type: 'retry' })
  assert.equal(retry.phase, 'preparing')
  assert.deepEqual(retry.clicks, [])
  assert.equal(transition(retry, { type: 'menu' }).phase, 'title')
})

test('Metronome squared curves are symmetric, monotone and zero beyond their cutoffs', () => {
  for (const mode of ['normal', 'hard', 'pieman'] as const) {
    const window = mode === 'normal' ? 50 : 40
    let previous = maxPoints[mode]
    for (let error = 0; error <= window * 3; error++) {
      const points = score([0, 500 + error], 120, mode)
      assert.equal(points, score([0, 500 - error], 120, mode))
      assert.ok(points <= previous && points >= 0)
      if (error >= window) assert.equal(points, 0)
      previous = points
    }
    assert.equal(score([0, 500 + window / 2], 120, mode), maxPoints[mode] / 4)
  }
  assert.equal(score([0, 475, 1000], 120, 'normal', 1), 47.5)
  assert.equal(score([0, 480, 1000], 120, 'hard', 1), 80)
  assert.equal(score([0, 480, 1000], 120, 'pieman', 1), 130)
})
