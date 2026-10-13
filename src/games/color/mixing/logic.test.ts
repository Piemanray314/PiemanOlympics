import assert from 'node:assert/strict'
import test from 'node:test'
import { initialState, roundScore, score, transition } from './logic.ts'
import { generatePuzzle, mixtures, mixLinear, mixRgb, quantize, reconstructionError, sameRgb, validPuzzle } from './mixing.ts'
import type { RGB } from '../shared/colors.ts'
import { linearToSrgb, oklabDistance, srgbToLinear } from '../shared/colors.ts'

const black: RGB = [0, 0, 0]
const white: RGB = [255, 255, 255]
test('mixes decode sRGB, retain float precision and only quantize display output', () => {
  assert.deepEqual(mixRgb(black, white), [127.5, 127.5, 127.5])
  assert.deepEqual(quantize(mixRgb(black, white)), [128, 128, 128])
  for (const c of mixLinear(black, white)) assert(Math.abs(c - 187.516030678) < 1e-7)
  assert.deepEqual(quantize(mixLinear(black, white)), [188, 188, 188])
  for (const c of [0, 0.0031308, 0.05, 0.5, 1]) assert(Math.abs(srgbToLinear(linearToSrgb(c)) - c) < 1e-8)
  for (const rgb of [black, white, [255, 0, 17] as const]) {
    assert.deepEqual(quantize(mixLinear(rgb, rgb)), rgb)
    assert.deepEqual(quantize(mixRgb(rgb, rgb)), rgb)
  }
  const a: RGB = [200, 40, 80]
  const b: RGB = [20, 180, 240]
  const average = mixRgb(a, b)
  const weighted = mixRgb(a, b, 0.7)
  for (let i = 0; i < 3; i++) {
    const recoveredA = (weighted[i] - 0.6 * average[i]) / 0.4
    assert(Math.abs(recoveredA - a[i]) < 1e-10)
    assert(Math.abs(2 * average[i] - recoveredA - b[i]) < 1e-10)
  }
  assert(!sameRgb(quantize(weighted), quantize(mixRgb(b, a, 0.7))))
})
test('generated puzzles have valid hidden RGB888 solutions, including degenerate RNGs', () => {
  let seed = 42
  const random = () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 2 ** 32 }
  for (const mode of ['normal', 'hard', 'pieman'] as const) {
    for (let i = 0; i < 100; i++) {
      const p = generatePuzzle(mode, random)
      assert(validPuzzle(p, mode))
      if (mode === 'hard') mixLinear(p.originals[0], p.colors[0]).forEach((c, i) => assert(Math.abs(c - mixLinear(p.colors[1], p.colors[2])[i]) < 1e-7))
      assert.equal(reconstructionError(p, p.originals, mode), 0)
      assert.equal(roundScore({ puzzle: p, guesses: p.originals, elapsedMs: 1, reviewMs: 0 }, mode), mode === 'normal' ? 15 : mode === 'hard' ? 25 : 35)
    }
    for (const rng of [() => 0, () => 0.5, () => 1 - Number.EPSILON]) assert(validPuzzle(generatePuzzle(mode, rng), mode))
  }
})
test('quantization-equivalent answers receive full credit and ordered guesses are not swapped', () => {
  const a: RGB = [0, 0, 0]
  const b: RGB = [255, 255, 255]
  const p = { originals: [a], colors: [b, quantize(mixLinear(a, b))] }
  const equivalent: RGB = [1, 1, 1]
  assert.deepEqual(quantize(mixLinear(equivalent, b)), p.colors[1])
  assert(oklabDistance(a, equivalent) > 0)
  assert.equal(reconstructionError(p, [equivalent], 'normal'), 0)
  const pieman = generatePuzzle('pieman', () => 0)
  assert.deepEqual(pieman.colors, mixtures(...pieman.originals as [RGB, RGB]))
  assert(reconstructionError(pieman, [...pieman.originals].reverse(), 'pieman') > 0.2)
  const guesses: RGB[] = [[120, 40, 30], [80, 100, 200]]
  assert.equal(reconstructionError(pieman, guesses, 'pieman'), reconstructionError(pieman, guesses, 'pieman'))
  assert(roundScore({ puzzle: pieman, guesses, elapsedMs: 1, reviewMs: 0 }, 'pieman') > 0)
})
test('deadline freezes guesses, results wait for continuation, and five rounds accumulate once', () => {
  let state = transition(initialState('pieman'), { type: 'start', now: 0 }, () => 0)
  state = transition(state, { type: 'adjust', picker: 0, index: 0, value: 20, round: 0, now: 9999 })
  const before = state.controls[0].rgb
  state = transition(state, { type: 'adjust', picker: 0, index: 0, value: 180, round: 0, now: 10500 })
  assert.equal(state.stage, 'review')
  assert.deepEqual(state.attempts[0].guesses[0], before)
  assert.equal(state.attempts[0].elapsedMs, 10000)
  assert.equal(transition(state, { type: 'submit', round: 0, now: 10501 }), state)
  state = transition(state, { type: 'continue', round: 0, now: 11000 }, () => 0)
  assert.equal(state.attempts[0].reviewMs, 1000)
  assert.equal(state.roundStartedAt, 11000)
  assert.equal(transition(state, { type: 'submit', round: 0, now: 11001 }), state)
  for (let round = 1; round < 5; round++) {
    const now = 11000 + (round - 1) * 100
    state = transition(state, { type: 'submit', round, now }, () => 0)
    assert.equal(state.phase, 'active')
    state = transition(state, { type: 'continue', round, now: now + 100 }, () => 0)
  }
  assert.equal(state.phase, 'final')
  assert.equal(state.attempts.length, 5)
  assert.equal(transition(state, { type: 'tick', now: 999999 }), state)
  const perfect = state.attempts.map(a => ({ ...a, guesses: a.puzzle.originals }))
  assert.equal(score(perfect, 'pieman'), 175)
  assert.equal(transition(state, { type: 'menu' }).phase, 'title')
  assert.equal(transition(state, { type: 'start', now: 999999 }, () => 0).attempts.length, 0)
})
