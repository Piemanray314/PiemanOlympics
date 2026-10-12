import assert from 'node:assert/strict'
import test from 'node:test'
import { reactionScore } from '../src/games/reaction/shared/scoring.ts'
import { reactionAwardTenths as simpleAward } from '../src/games/reaction/simple/logic.ts'
import { reactionAwardTenths as quadrantAward } from '../src/games/reaction/quadrant/logic.ts'

const anchors = [[100, 11], [130, 10], [140, 9], [150, 8], [165, 7], [180, 6], [200, 5], [230, 4], [270, 3], [330, 2], [420, 1], [600, 0]]
const targets = [100.00000000000001, 100.01, 101, 150, 200, 250, 300, 1000, 1e300, Number.MAX_VALUE]
function close(actual: number, expected: number, tolerance = 1e-10) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`)
}

test('reference PCHIP reproduces every anchor and independent cubic midpoint values', () => {
  for (const [x, y] of anchors) close(reactionScore(x, 200), y)
  close(reactionScore(115, 200), 10.704545454545455)
  close(reactionScore(145, 200), 8.47635135135135)
  close(reactionScore(510, 200), 0.3685897435897436)
  assert.notEqual(reactionScore(115, 200), 10.5)
})

test('scaling retains anchors, soft cap, and original-coordinate exponential tail', () => {
  for (const t of targets.filter((t) => t < 1e300)) {
    for (const [z, y] of anchors) {
      const x = z <= 200 ? 100 + (z - 100) / 100 * (t - 100) : z / 200 * t
      // Near 100 the finite input grid cannot represent every scaled anchor.
      if (t > 100.001) close(reactionScore(x, t), y)
    }
    close(reactionScore(t, t), 5)
    close(reactionScore(3 * t, t), 0)
    close(reactionScore(8 * t, t), -5 + 5 / Math.E)
  }
})

test('scores are monotone and bounded, without overshoot, including extreme finite inputs', () => {
  for (const t of targets) {
    const samples = [-Number.MAX_VALUE, -1, 0, 100, t, ...Array.from({ length: 4001 }, (_, i) => (i / 4000) * t * 10), Number.MAX_VALUE]
      .filter(Number.isFinite).sort((a, b) => a - b)
    let previous = 11
    for (const x of samples) {
      const score = reactionScore(x, t)
      assert.ok(score > -5 && score <= 11, `range x=${x}, t=${t}: ${score}`)
      assert.ok(score <= previous + 1e-12, `monotonic x=${x}, t=${t}`)
      previous = score
    }
  }
  for (let i = 1; i < anchors.length; i++) {
    const [start, upper] = anchors[i - 1]
    const [end, lower] = anchors[i]
    for (let j = 0; j <= 100; j++) {
      const score = reactionScore(start + (end - start) * j / 100, 200)
      assert.ok(score >= lower - 1e-12 && score <= upper + 1e-12)
    }
  }
})

test('piecewise boundaries are continuous and parameters are validated', () => {
  for (const t of [101, 150, 200, 250, 1000]) {
    for (const x of [100, t, 3 * t]) {
      const epsilon = Math.min(t - 100, 1) * 1e-7
      close(reactionScore(x - epsilon, t), reactionScore(x, t), 1e-5)
      close(reactionScore(x + epsilon, t), reactionScore(x, t), 1e-5)
    }
  }
  for (const bad of [NaN, Infinity, -Infinity]) {
    assert.throws(() => reactionScore(bad, 200))
    assert.throws(() => reactionScore(100, bad))
  }
  for (const t of [-1, 0, 100]) assert.throws(() => reactionScore(100, t))
})

test('games use their approved targets, separate bonuses, and symmetric award rounding', () => {
  for (const [award, t] of [[simpleAward, 200], [quadrantAward, 300]] as const) {
    for (const [mode, bonus] of [['normal', 0], ['hard', 2], ['pieman', 4]] as const) {
      assert.equal(award(100, mode), (11 + bonus) * 10)
      assert.equal(award(t, mode), (5 + bonus) * 10)
      assert.equal(award(3 * t, mode), bonus * 10)
      assert.equal(award(8 * t, mode), [-32, -12, 8][bonus / 2])
    }
    // Exact half-tenth tail values, both positive and negative awards.
    const x = t * (3 - 5 * Math.log(1 - 0.05 / 5))
    assert.equal(award(x, 'normal'), -1)
    assert.equal(award(x, 'hard'), 20)
  }
})
