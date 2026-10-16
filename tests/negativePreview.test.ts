import assert from 'node:assert/strict'
import test from 'node:test'
import * as alternate from '../src/games/speed/alternate/logic.ts'
import * as compare from '../src/games/speed/compare/logic.ts'
import * as speedAim from '../src/games/aim/speed-aim/logic.ts'
import * as precision from '../src/games/aim/precision/logic.ts'
import { result as alternateResult, validateRecord as validAlternate } from '../src/games/speed/alternate/records.ts'
import { result as compareResult, validateRecord as validCompare } from '../src/games/speed/compare/records.ts'
import { result as speedAimResult, validateRecord as validSpeedAim } from '../src/games/aim/speed-aim/records.ts'
import { result as precisionResult, validateRecord as validPrecision } from '../src/games/aim/precision/records.ts'

test('negative live totals retain penalties, recover through correct inputs and clamp only completed scores', () => {
  for (const difficulty of ['normal', 'hard', 'pieman'] as const) {
    for (const game of [alternate, compare, speedAim, precision]) {
      assert(game.currentScore(0, 2, difficulty) < 0)
      assert.equal(game.score(0, 2, difficulty), 0)
      assert(game.currentScore(1, 2, difficulty) > game.currentScore(0, 2, difficulty))
      assert(game.currentScore(100, 2, difficulty) > 0)
      assert.equal(game.score(100, 2, difficulty), game.currentScore(100, 2, difficulty))
    }
    assert.equal(compare.currentScore(0, 2, difficulty, 1), -2)
    assert.equal(compare.score(0, 2, difficulty, 1), 0)
    assert.equal(precision.currentScore(0, 2, difficulty, 1), -(difficulty === 'hard' ? 8 : precision.config[difficulty].penalty * 2))
    assert.equal(precision.score(0, 2, difficulty, 1), 0)
  }
})

test('negative attempts finish with valid zero-point records and retain raw mistake counts', () => {
  for (const difficulty of ['normal', 'hard', 'pieman'] as const) {
    for (const [result, validate] of [
      [alternateResult({ ...alternate.initialState, difficulty, phase: 'final', wrong: 2, elapsedMs: alternate.DURATION }), validAlternate],
      [compareResult({ ...compare.initialState, difficulty, phase: 'final', wrong: 2, elapsedMs: compare.DURATION }), validCompare],
      [speedAimResult({ ...speedAim.initialState, difficulty, phase: 'final', misses: 2, elapsedMs: speedAim.DURATION }), validSpeedAim],
      [precisionResult({ ...precision.initialState, difficulty, phase: 'final', misses: 2, elapsedMs: precision.DURATION }), validPrecision],
    ] as const) {
      assert.equal(result.score, 0)
      assert(validate({ ...result, runId: crypto.randomUUID(), completedAt: new Date().toISOString() }))
      assert(Object.values(result.details).includes(2))
    }
  }
})
