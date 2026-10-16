import assert from 'node:assert/strict'
import test from 'node:test'
import type { RunRecord } from '../src/types/records.ts'
import { minimumRunDuration } from '../worker/runDuration.ts'
import { onlineGames } from '../worker/games.ts'
import { minimumElapsedMs as cupsMinimum } from '../src/games/focus/cups/logic.ts'

const record = (gameId: string, details: object = {}, difficultyId = 'normal', scoringVersion = 1): RunRecord => ({
  gameId, details, difficultyId, scoringVersion, runId: 'duration-fixture', completedAt: '2026-10-13T00:00:00.000Z', score: 0,
})
test('every registered game has an explicitly audited duration policy', () => {
  const ids = [
    'speed-unity', 'speed-unique', 'speed-spam', 'speed-rotation', 'speed-alternate', 'speed-compare', 'speed-match-pairs', 'speed-match-remove',
    'aim-speed-aim', 'aim-tracking', 'aim-precision', 'aim-range', 'aim-shot', 'physics-shot-advanced', 'reaction-simple', 'reaction-grid', 'reaction-circles', 'reaction-sound',
    'timing-basic', 'timing-stopwatch', 'timing-metronome', 'memory-numbers', 'memory-position', 'memory-grid', 'memory-absolution',
    'focus-jumble', 'focus-cups', 'focus-counting', 'focus-flexibility', 'color-imposter', 'color-replicate', 'color-lightness', 'color-mixing',
  ]
  // Replay games check tick/dt against captured elapsed time in their upload API.
  assert.deepEqual(onlineGames.filter(g => !('replaySubmission' in g.metadata)).map(g => g.metadata.id).sort(), ids.sort())
})
test('fixed timers include time-wasting transitions but never add virtual penalties', () => {
  for (const [game, ms] of Object.entries({ unity: 40000, unique: 40000, spam: 10000, rotation: 10000, alternate: 10000, compare: 15000 })) {
    assert.equal(minimumRunDuration(record(`speed-${game}`, { penaltyMs: 9000, wrongAnswers: 10 })), ms)
  }
  for (const game of ['speed-aim', 'tracking', 'precision']) assert.equal(minimumRunDuration(record(`aim-${game}`)), 15000)
  assert.equal(minimumRunDuration(record('color-imposter')), 30000)
})
test('reaction floors use earliest randomized onset, actual visual response and no virtual penalties', () => {
  const rounds = Array.from({ length: 5 }, () => ({ reactionMs: 100, penaltyPoints: 100 }))
  for (const [mode, wait] of Object.entries({ normal: 1500, hard: 1000, pieman: 500 })) {
    for (const id of ['reaction-simple', 'reaction-grid']) assert.equal(minimumRunDuration(record(id, { rounds }, mode, 4)), 5 * (wait + 100))
  }
  assert.equal(minimumRunDuration(record('reaction-circles', { rounds })), 10500)
  assert.equal(minimumRunDuration(record('reaction-sound', { rounds }, 'hard')), 4000)
  assert.equal(minimumRunDuration(record('reaction-sound', { rounds }, 'pieman')), 5000)
})
test('memory floors preserve original exposure rules, retention, automatic wins and terminal waits', () => {
  assert.equal(minimumRunDuration(record('memory-numbers', { completedRounds: 2 }, 'normal', 1)), 12000)
  assert.equal(minimumRunDuration(record('memory-numbers', { completedRounds: 2 }, 'normal', 3)), 10500)
  assert.equal(minimumRunDuration(record('memory-numbers', { completedRounds: 2 }, 'pieman', 1)), 21000)
  assert.equal(minimumRunDuration(record('memory-numbers', { completedRounds: 2, automaticRounds: 1, reason: 'timeout' }, 'pieman', 3)), 44000)
  assert.equal(minimumRunDuration(record('memory-grid', { cleared: 3, reason: 'mistakes' })), 15000)
  assert.equal(minimumRunDuration(record('memory-grid', { cleared: 32, reason: 'complete' })), 128000)
})
test('Focus and Replicate floors include required reveals, movements, fades and completed rounds', () => {
  assert.equal(minimumRunDuration(record('focus-jumble', { cleared: 1 })), 8000)
  assert.equal(minimumRunDuration(record('focus-jumble', { cleared: 25 }, 'pieman')), 100000)
  for (const version of [1, 2, 3]) for (const mode of ['normal', 'hard', 'pieman'] as const) {
    assert.equal(minimumRunDuration(record('focus-cups', { wins: 22 }, mode, version)), Math.floor(cupsMinimum(22, mode, version)))
  }
  assert.equal(minimumRunDuration(record('focus-counting', { cleared: 3, automaticRounds: 2, reason: 'timeout' })), 27000)
  assert.equal(minimumRunDuration(record('focus-counting', { cleared: 3, reason: 'saturated' })), 9000)
  assert.equal(minimumRunDuration(record('color-replicate')), 15000)
  assert.equal(minimumRunDuration(record('color-replicate', {}, 'pieman')), 20000)
})
test('timing uses the recorded schedule and real stopwatch speed, without target-time or human-speed assumptions', () => {
  assert.equal(minimumRunDuration(record('timing-basic', { spawns: [0, 5000] }, 'pieman', 1)), 6800)
  assert.equal(minimumRunDuration(record('timing-basic', { spawns: [0, 5000] }, 'pieman', 2)), 6700)
  assert.equal(minimumRunDuration(record('timing-stopwatch', { attempts: [{ stoppedMs: 10000, speed: 2 }, { stoppedMs: 1500.5, speed: 1.5 }] }, 'pieman')), 6000)
  assert.equal(minimumRunDuration(record('timing-metronome', { clicks: [6000, 8123.9] })), 8123)
})
test('untimed/early-finish games have no invented floor; physical elapsed excludes Absolution penalties', () => {
  for (const id of ['speed-match-pairs', 'speed-match-remove', 'memory-position', 'memory-absolution', 'color-lightness', 'color-mixing']) {
    assert.equal(minimumRunDuration(record(id, { elapsedMs: 0, mistakes: 20 })), 0)
    assert.equal(minimumRunDuration(record(id, { elapsedMs: 400.9, mistakes: 20 })), 400)
  }
  assert.equal(minimumRunDuration(record('aim-range', { durationMs: 12 })), 12)
  assert.equal(minimumRunDuration(record('color-mixing', { elapsedMs: 20 }, 'pieman')), 20)
})

test('Shot Advanced uses its replay-validated actual duration without inventing a timer', () => {
  assert.equal(minimumRunDuration(record('physics-shot-advanced', { elapsedMs: 5600 })), 5600)
})
