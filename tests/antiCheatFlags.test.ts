import assert from 'node:assert/strict'
import test from 'node:test'
import { behavioralFlags, deviation } from '../src/data/antiCheatFlags.ts'
import { scoreFlags } from '../src/data/runFlags.ts'
import type { RunRecord } from '../src/types/records.ts'
import type { RunEvidence } from '../src/types/telemetry.ts'

const record = (gameId: string, difficultyId = 'normal', score = 0, details: object = {}, telemetry: RunEvidence = {}): RunRecord => ({
  gameId, difficultyId, score, details, telemetry, antiCheatVersion: 1, scoringVersion: 4, runId: 'flag-fixture', completedAt: '2026-10-14T00:00:00.000Z',
})
const has = (r: RunRecord, flag: string) => behavioralFlags(r).includes(flag as 'suspicious')
const times = (count: number, spacing: number) => Array.from({ length: count }, (_, i) => i * spacing)

test('difficulty-specific Unity/Unique thresholds replace old bounds and are strictly above', () => {
  for (const [id, bounds] of [['speed-unity', [[80, 100], [100, 120], [120, 150]]], ['speed-unique', [[75, 95], [100, 120], [120, 160]]]] as const) {
    for (const [i, mode] of ['normal', 'hard', 'pieman'].entries()) {
      const r = record(id, mode)
      const [suspicious, cheated] = bounds[i]
      assert.deepEqual(scoreFlags({ ...r, score: suspicious }, undefined, 1), [])
      assert.deepEqual(scoreFlags({ ...r, score: suspicious + 0.1 }, undefined, 1), ['suspicious'])
      assert.deepEqual(scoreFlags({ ...r, score: cheated + 0.1 }, undefined, 1), ['likely-cheated', 'suspicious'])
    }
  }
  for (const id of ['focus-cups', 'color-imposter', 'memory-numbers']) assert.deepEqual(scoreFlags(record(id, 'normal', 100), undefined, 1), [])
  assert.deepEqual(scoreFlags(record('memory-numbers', 'hard', 133), 132, 1), ['likely-cheated'])
})
test('Reaction rules preserve strict/inclusive boundaries, round counts and no-penalty consistency', () => {
  for (const id of ['reaction-simple', 'reaction-circles', 'reaction-grid', 'reaction-sound']) for (const mode of ['normal', 'hard', 'pieman']) {
    const make = (values: number[], penaltyPoints = 0) => record(id, mode, 0, { rounds: values.map(reactionMs => ({ reactionMs, penaltyPoints })) })
    assert(has(make([500, 502, 505, 505, 505]), 'likely-cheated'))
    assert(has(make([500, 502, 505, 507, 508]), 'suspicious'))
    assert(!has(make([500, 502, 505, 507, 508]), 'likely-cheated'))
    assert.deepEqual(behavioralFlags(make([500, 502, 505, 507, 508], 1)), [])
    assert(has(make([40, 40, 40, 40, 500], 1), 'suspicious'))
    assert(has(make([40, 40, 40, 40, 500], 1), 'likely-cheated'))
  }
})
test('matching uses physical elapsed excluding virtual penalties and first-four completion timestamps', () => {
  assert(has(record('speed-match-pairs', 'normal', 0, { elapsedMs: 1599, pairsMatched: 10, mistakes: 999 }), 'suspicious'))
  assert(!has(record('speed-match-pairs', 'normal', 0, { elapsedMs: 1600, pairsMatched: 10 }), 'suspicious'))
  assert(has(record('speed-match-remove', 'normal', 0, { elapsedMs: 10000, removed: 20 }, { matches: [100, 200, 300, 499] }), 'likely-cheated'))
  assert(!has(record('speed-match-remove', 'normal', 0, { elapsedMs: 10000, removed: 20 }, { matches: [100, 200, 300, 1000] }), 'suspicious'))
})
test('Spam evaluates each documented timing/error-count rule with correct score gates', () => {
  assert(has(record('speed-spam', 'normal', 45.1, {}, { clicks: times(195, 10) }), 'likely-cheated'))
  assert(has(record('speed-spam', 'normal', 45, {}, { clicks: times(195, 15) }), 'suspicious'))
  assert(!has(record('speed-spam', 'normal', 45, {}, { clicks: times(100, 100) }), 'likely-cheated'))
  assert(has(record('speed-spam', 'normal', 50, {}, { clicks: times(200, 50) }), 'suspicious'))
  assert(!has(record('speed-spam', 'hard', 29.9, {}, { incorrect: 0 }), 'suspicious'))
  assert(has(record('speed-spam', 'hard', 30, {}, { incorrect: 5 }), 'suspicious'))
  assert(!has(record('speed-spam', 'hard', 30, {}, { incorrect: 2 }), 'likely-cheated'))
  assert(has(record('speed-spam', 'hard', 30, {}, { incorrect: 1 }), 'likely-cheated'))
  assert.deepEqual(behavioralFlags(record('speed-spam', 'hard', 30, {}, { incorrect: 6 })), [])
  assert(has(record('speed-spam', 'pieman', 40, {}, { incorrect: 2 }), 'likely-cheated'))
  assert(has(record('speed-spam', 'pieman', 30, {}, { incorrect: 51 }), 'suspicious'))
  assert(!has(record('speed-spam', 'pieman', 39.9, {}, { incorrect: 51 }), 'likely-cheated'))
})

test('Spam general interval rules apply to every difficulty with strict score and range boundaries', () => {
  for (const mode of ['normal', 'hard', 'pieman']) {
    const make = (width: number, score = 45.1) => record('speed-spam', mode, score, {}, {
      clicks: times(100, 100).map((v, i) => v + (i % 2 ? width / 2 : 0)), incorrect: 10,
    })
    assert(has(make(5.999), 'likely-cheated'))
    assert(!has(make(6), 'likely-cheated'))
    assert(has(make(10.999), 'suspicious'))
    assert.deepEqual(behavioralFlags(make(11)), [])
    assert.deepEqual(behavioralFlags(make(0, 45)), [])
  }
})

test('Spam inactivity includes exactly two seconds between attempts or at the end, with independent score gates', () => {
  for (const mode of ['normal', 'hard', 'pieman']) {
    const make = (clicks: number[], score: number) => record('speed-spam', mode, score, {}, { clicks, incorrect: 10 })
    const trailing = times(81, 100)
    const interior = times(80, 90).map((v, i) => v + (i >= 40 ? 1910 : 0))
    for (const clicks of [trailing, interior]) {
      assert.deepEqual(behavioralFlags(make(clicks, 29.9)), [])
      assert.deepEqual(behavioralFlags(make(clicks, 30)), ['suspicious'])
      assert.deepEqual(behavioralFlags(make(clicks, 39.9)), ['suspicious'])
      assert.deepEqual(behavioralFlags(make(clicks, 40)), ['likely-cheated', 'suspicious'])
    }
    assert.deepEqual(behavioralFlags(make([...trailing.slice(0, -1), 8000.001], 40)), [])
    assert.deepEqual(behavioralFlags(make(times(100, 100).map(v => v + 50000), 40)), [], 'Ready waiting is not part of the run')
    assert.deepEqual(behavioralFlags(make([], 40)), [])
  }
})

test('Spam Hard rapid-input thresholds require more than twenty strict intervals and do not leak to other modes', () => {
  const make = (mode: string, interval: number, intervals = 21, score = 30) => record('speed-spam', mode, score, {}, {
    clicks: [...times(intervals + 1, interval), ...times(10, 900).map(v => v + 1500)], incorrect: 10,
  })
  assert.deepEqual(behavioralFlags(make('hard', 49.999)), ['suspicious'])
  assert.deepEqual(behavioralFlags(make('hard', 50)), [])
  assert.deepEqual(behavioralFlags(make('hard', 29.999)), ['likely-cheated', 'suspicious'])
  assert.deepEqual(behavioralFlags(make('hard', 30)), ['suspicious'])
  assert.deepEqual(behavioralFlags(make('hard', 20, 20)), [])
  assert.deepEqual(behavioralFlags(make('hard', 20, 21, 29.9)), [])
  for (const mode of ['normal', 'pieman']) assert.deepEqual(behavioralFlags(make(mode, 20)), [])
})
test('Rotation and fixed-position gates exempt scores at or below 30', () => {
  for (const id of ['speed-alternate', 'speed-compare']) {
    assert(!has(record(id, 'normal', 30, {}, { positions: [[1, 2]] }), 'likely-cheated'))
    assert(has(record(id, 'normal', 30.1, {}, { positions: [[1, 2]] }), 'likely-cheated'))
  }
  const rotation = Array.from({ length: 101 }, (_, i): [number, number] => [i * 100, 10])
  assert.deepEqual(behavioralFlags(record('speed-rotation', 'normal', 30, {}, { rotation })), [])
  assert(has(record('speed-rotation', 'normal', 30.1, {}, { rotation }), 'likely-cheated'))
  assert(has(record('speed-rotation', 'normal', 0, {}, { rotation: rotation.map(p => [p[0], 12.1]) }), 'likely-cheated'))
  assert(has(record('speed-rotation', 'normal', 31, {}, { rotation: rotation.map(p => [p[0], 12.1]) }), 'likely-cheated'))
  assert(has(record('speed-alternate', 'pieman', 61, {}, { positions: times(10, 1).map(n => [n, n]), pairsSame: true }), 'suspicious'))
})
test('Aim intervals, center fractions, spawn age and full-run time-weighted tracking boundaries', () => {
  assert(has(record('aim-speed-aim', 'normal', 0, {}, { clicks: times(10, 25) }), 'likely-cheated'))
  assert(!has(record('aim-precision', 'normal', 0, {}, { center: [2, 4] }), 'suspicious'))
  assert(has(record('aim-precision', 'normal', 0, {}, { center: [3, 4] }), 'likely-cheated'))
  assert(has(record('aim-range', 'normal', 0, {}, { earlyHits: 5 }), 'suspicious'))
  assert(!has(record('aim-range', 'normal', 0, {}, { earlyHits: 7 }), 'likely-cheated'))
  assert(has(record('aim-tracking', 'normal', 0, {}, { tracking: [4499, 15000] }), 'likely-cheated'))
  assert(!has(record('aim-tracking', 'normal', 0, {}, { tracking: [4500, 15000] }), 'likely-cheated'))
  assert.deepEqual(behavioralFlags(record('aim-tracking', 'normal', 0, {}, { tracking: [1, 14900] })), [])
})
test('Numbers first-to-last edits, Position CPS, Grid delays and Absolution recall/interval rules', () => {
  const typing: [number, number, number][] = Array.from({ length: 10 }, (_, i) => [i + 1, i < 5 ? 9999 : 499, 2])
  assert(has(record('memory-numbers', 'normal', 109, { completedRounds: 10 }, { typing }), 'suspicious'))
  assert(has(record('memory-numbers', 'normal', 30, { completedRounds: 10 }, { typing }), 'likely-cheated'))
  assert(!has(record('memory-numbers', 'normal', 30, { completedRounds: 9 }, { typing }), 'likely-cheated'))
  assert(!has(record('memory-position', 'normal', 46, {}, { clicks: [0, 1, 2] }), 'likely-cheated'))
  assert(has(record('memory-position', 'normal', 46.1, {}, { clicks: [0, 100, 200] }), 'likely-cheated'))
  const grids: [number, number, number, number][] = [[9, 2000, 5, 1000], [10, 2000, 6, 1000], [11, 2000, 10, 500]]
  assert(has(record('memory-grid', 'normal', 0, { cleared: 10, reason: 'mistakes' }, { grids }), 'suspicious'))
  assert(has(record('memory-grid', 'normal', 0, { cleared: 10 }, { grids }), 'likely-cheated'))
  assert(!has(record('memory-grid', 'normal', 0, { cleared: 10, reason: 'complete' }, { grids }), 'suspicious'))
  assert(has(record('memory-absolution', 'hard', 0, { mistakes: 0 }, { recallMs: 999 }), 'likely-cheated'))
  assert(!has(record('memory-absolution', 'hard', 0, { mistakes: 0 }, { recallMs: 1000 }), 'likely-cheated'))
  assert(has(record('memory-absolution', 'pieman', 0, { mistakes: 10 }, { recallMs: 10000, clicks: times(25, 1000) }), 'likely-cheated'))
})
test('Cups and Imposter require qualifying consecutive rounds, not isolated delays or wins', () => {
  assert(has(record('focus-cups', 'normal', 0, {}, { answers: [[16, 10001], [17, 10001], [18, 10001]] }), 'suspicious'))
  assert(!has(record('focus-cups', 'normal', 0, {}, { answers: [[15, 10001], [16, 10001], [17, 10001]] }), 'suspicious'))
  assert(has(record('color-imposter', 'normal', 0, {}, { boards: [[1000, 11], [1100, 10], [1300, 10], [1500, 10]] }), 'likely-cheated'))
  assert(!has(record('color-imposter', 'normal', 0, {}, { boards: [[1000, 11], [1100, 11], [1300, 10], [1500, 10]] }), 'likely-cheated'))
  assert(has(record('color-imposter', 'pieman', 40, {}, { clicks: times(10, 1000) }), 'likely-cheated'))
})
test('Color impurity thresholds and Timing RAW timestamp variance are inclusive/strict as specified', () => {
  for (const [id, cap, suspicious, cheated] of [['color-replicate', 75, 0.9, 0.95], ['color-mixing', 75, 0.6, 0.85]] as const) {
    assert(!has(record(id, 'normal', cap), 'suspicious'))
    assert(has({ ...record(id, 'normal', cap * suspicious), impure: true }, 'suspicious'))
    assert(has({ ...record(id, 'normal', cap * cheated), impure: true }, 'likely-cheated'))
  }
  assert.equal(deviation([1000000, 1000006]), 3)
  assert(has(record('timing-basic', 'normal', 0, {}, { clicks: [1000000, 1000006] }), 'likely-cheated'))
  assert(!has(record('timing-basic', 'normal', 0, {}, { clicks: times(20, 500) }), 'suspicious'))
  const attempts = Array.from({ length: 5 }, () => ({ errorMs: -2.9 }))
  assert(has(record('timing-stopwatch', 'pieman', 0, { attempts }, { clicks: times(5, 5000) }), 'likely-cheated'))
})

test('Imposter uses the range of consecutive intervals in every mode, strictly above 30 points', () => {
  for (const mode of ['normal', 'hard', 'pieman']) {
    const make = (spread: number, score = 30.1, center: [number, number] = [0, 4]) => record('color-imposter', mode, score, {}, { clicks: [100, 1100, 2100 + spread], center })
    assert.deepEqual(behavioralFlags(make(0, 30)), [])
    assert(has(make(99.999), 'likely-cheated'))
    assert(!has(make(100), 'likely-cheated'))
    assert(has(make(100), 'suspicious'))
    assert(has(make(249.999), 'suspicious'))
    assert(!has(make(250), 'suspicious'))
    assert(!has(make(150, 40), 'likely-cheated'), 'The former Pieman 200ms rule is replaced')
    assert(!has(make(300, 31, [3, 4]), 'likely-cheated'), 'Exactly 75% is allowed')
    assert(has(make(300, 31, [76, 100]), 'likely-cheated'))
    assert(!has(make(300, 30, [4, 4]), 'likely-cheated'))
  }
  assert.deepEqual(behavioralFlags(record('color-imposter', 'normal', 31, {}, { clicks: [100, 1100] })), [], 'One interval has no range')
})

test('Spam and Alternate hold histograms use 10ms bins, a 20-point gate and exact mode/runner-up ratios', () => {
  const presses = (counts: number[]): [number, number][] => counts.flatMap((count, bin) => Array.from({ length: count }, () => bin * 10 + 9.999)).map((duration, index) => [index, duration])
  for (const game of ['speed-spam', 'speed-alternate']) for (const mode of ['normal', 'hard', 'pieman']) {
    const make = (counts: number[], score = 20) => record(game, mode, score, {}, { presses: presses(counts) })
    assert.deepEqual(behavioralFlags(make([20, 10], 19.9)), [])
    assert(has(make([20, 10]), 'likely-cheated'))
    assert(!has(make([19, 10]), 'likely-cheated'))
    assert(has(make([17, 10, 8]), 'suspicious'))
    assert(!has(make([17, 10, 8]), 'likely-cheated'))
    assert.deepEqual(behavioralFlags(make([16, 10, 8])), [])
    assert.deepEqual(behavioralFlags(make([10, 10])), [], 'Tied modes have a ratio of one')
    assert(has(make([30]), 'likely-cheated'), 'A single occupied bin has zero in the runner-up bin')
    assert.deepEqual(behavioralFlags(make([1])), [], 'One completed press cannot establish a distribution')
    assert.deepEqual(behavioralFlags(make([])), [])
  }
  const boundary = record('speed-spam', 'normal', 20, {}, { presses: [...Array.from({ length: 17 }, (_, i): [number, number] => [i, 9.999]), ...Array.from({ length: 10 }, (_, i): [number, number] => [i + 17, 10])] })
  assert(has(boundary, 'suspicious'))
  assert(!has(boundary, 'likely-cheated'), '10ms belongs to the next bin without rounding raw durations')
})
