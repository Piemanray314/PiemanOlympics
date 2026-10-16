import type { RunRecord } from '../src/types/records.ts'
import { validEvidence } from '../src/data/runEvidence.ts'
import { EARLY_HIT_MS } from '../src/games/aim/range/logic.ts'
import { assert } from './security.ts'

export function validateRunEvidence(r: RunRecord, currentInputs = false) {
  assert(r.antiCheatVersion === 1, 400, 'Refresh the site to submit runs with current anti-cheat evidence')
  const e = r.telemetry
  const d = r.details as Record<string, unknown>
  const id = r.gameId
  const needs = ['speed-match-remove', 'speed-spam', 'speed-rotation', 'speed-alternate', 'speed-compare', 'aim-speed-aim', 'aim-precision', 'aim-range', 'aim-tracking', 'memory-numbers', 'memory-position', 'memory-grid', 'memory-absolution', 'focus-cups', 'color-imposter', 'timing-basic', 'timing-stopwatch', 'timing-metronome'].includes(id)
  assert(!needs || e && validEvidence(e) && !e.overflow, 400, 'Missing, malformed or incomplete anti-cheat evidence')
  if (!e) return
  assert(validEvidence(e) && !e.overflow, 400, 'Invalid anti-cheat evidence')
  const clicks = e.clicks
  const equalClicks = (count: number) => assert(clicks && clicks.length === count, 400, 'Input evidence does not match completed run')
  const integer = (n: number) => Number.isSafeInteger(n) && n >= 0
  if (id === 'speed-spam') {
    assert(clicks && e.incorrect !== undefined && integer(e.incorrect) && clicks.length === Number(d.inputs) + e.incorrect, 400, 'Spam input evidence is inconsistent')
    if (r.difficultyId === 'normal') assert(e.incorrect === 0, 400, 'Normal Spam has no incorrect input count')
  }
  if (['speed-spam', 'speed-alternate'].includes(id) && (currentInputs || e.presses !== undefined)) {
    assert(e.presses && clicks, 400, 'Refresh the site to collect press-release evidence')
    assert(e.presses.length <= clicks.length && new Set(e.presses.map(row => row[0])).size === e.presses.length
      && e.presses.every(([index, duration]) => integer(index) && index < clicks.length && duration <= 10000
        && clicks[index] + duration < clicks[0] + 10000), 400, 'Invalid press-release evidence')
  }
  if (['speed-alternate', 'speed-compare'].includes(id)) {
    equalClicks(Number(d.correct) + Number(d.wrong))
    assert(e.positions && e.positions.length <= clicks!.length && new Set(e.positions.map(p => JSON.stringify(p))).size === e.positions.length, 400, 'Invalid click positions')
    if (id === 'speed-alternate') assert(typeof e.pairsSame === 'boolean', 400, 'Missing paired-position evidence')
  }
  if (id === 'speed-match-remove') assert(e.matches && e.matches.length === d.removed && e.matches.at(-1)! <= Number(d.elapsedMs), 400, 'Match completion evidence is inconsistent')
  if (['aim-speed-aim', 'aim-precision', 'aim-range'].includes(id)) {
    const count = id === 'aim-range' ? Number(d.attempts) : Number(d.hits) + Number(d.misses)
    equalClicks(count)
    const hits = id === 'aim-range' ? (d.hitTargets as unknown[]).length : Number(d.hits)
    assert(e.center && e.center[1] === count && integer(e.center[0]) && e.center[0] <= hits, 400, 'Invalid center-hit evidence')
    if (id === 'aim-range') {
      assert(e.earlyHits !== undefined && integer(e.earlyHits) && e.earlyHits <= hits, 400, 'Invalid spawn-to-hit evidence')
      const duration = Number(d.durationMs)
      const spawnFloor = Math.max(0, hits - 1) * 500 + (hits > 0 && e.earlyHits === 0 ? EARLY_HIT_MS : 0)
      assert(duration + 1e-7 >= spawnFloor && (clicks!.at(-1) ?? 0) <= duration + 1e-7, 400, 'Range duration is inconsistent with target spawns')
    }
  }
  if (id === 'aim-tracking') assert(e.tracking && e.tracking[1] <= 15000 + 1e-7 && e.tracking[1] + 1e-7 >= Number(d.onTargetMs)
    && e.tracking[0] + 1e-7 >= e.tracking[1] - Number(d.onTargetMs)
    && e.tracking[0] <= Number(d.onTargetMs) + (e.tracking[1] - Number(d.onTargetMs)) * Math.hypot(1.5, 1) * 8 + 1e-7, 400, 'Invalid tracking-distance evidence')
  if (id === 'speed-rotation') assert(e.rotation && e.rotation.length >= 2 && e.rotation.at(-1)![0] === 10000 && e.rotation.every(row => row[0] <= 10000 && row[1] <= Number(d.rotations) / Math.max(0.001, Math.min(1, row[0] / 1000)) + 1e-7), 400, 'Incomplete rotation-rate evidence')
  if (id === 'memory-numbers') assert(e.typing && e.typing.length === d.completedRounds && e.typing.every((row, i) => row[0] === i + 1 && integer(row[2]) && row[2] >= 1 && row[1] <= 10000), 400, 'Incomplete typing evidence')
  if (id === 'memory-position') equalClicks((d.guesses as unknown[]).length)
  if (id === 'memory-grid') assert(e.grids && e.grids.length === Number(d.cleared) + (d.reason === 'complete' ? 0 : 1)
    && e.grids.every((row, i) => row[0] === i + 1 && integer(row[2]) && row[2] >= 1 && row[1] + row[3] <= Number(d.elapsedMs)), 400, 'Incomplete Grid evidence')
  if (id === 'memory-absolution') {
    equalClicks((d.attempts as unknown[]).length)
    assert(e.recallMs !== undefined && e.recallMs <= Number(d.elapsedMs), 400, 'Missing memorization evidence')
  }
  if (id === 'focus-cups') assert(e.answers && e.answers.length === Number(d.wins) + (r.scoringVersion >= 4 && d.wins === (r.difficultyId === 'normal' ? 75 : 70) ? 0 : 1)
    && e.answers.every((row, i) => row[0] === i + 1 && row[1] <= Number(d.elapsedMs)), 400, 'Incomplete Cups answer evidence')
  if (id === 'color-imposter') {
    assert(clicks && e.boards && e.boards.length === d.cleared && e.boards.every(row => row[0] <= 30000 && Number.isInteger(row[1]) && row[1] >= 1 && row[1] <= 60), 400, 'Incomplete Imposter evidence')
    const identified = Number(d.identified ?? d.cleared)
    assert(clicks.length === identified + Number(d.wrong) && clicks.every(at => at <= 30000), 400, 'Inconsistent Imposter click evidence')
    if (currentInputs || e.center !== undefined) assert(e.center && e.center[1] === clicks.length && integer(e.center[0]) && e.center[0] <= e.center[1], 400, 'Incomplete Imposter click geometry evidence; refresh the site')
  }
  if (id === 'timing-stopwatch') {
    const attempts = d.attempts as { stoppedMs: number; speed: number }[]
    equalClicks(5)
    assert(attempts.every((a, i) => clicks![i] - (clicks![i - 1] ?? 0) + 1e-7 >= a.stoppedMs / a.speed), 400, 'Stopwatch input timestamps are inconsistent')
  }
  if (id === 'timing-metronome') {
    equalClicks(20)
    const reported = d.clicks as number[]
    assert(reported.every((at, i) => i === 0 || Math.abs((clicks![i] - clicks![i - 1]) - (at - reported[i - 1])) < 1e-7), 400, 'Metronome raw timestamps are inconsistent')
  }
  if (id === 'timing-basic') assert(clicks && clicks.length >= (d.hits as unknown[]).filter(v => v !== null).length, 400, 'Missing Timing click evidence')
}
