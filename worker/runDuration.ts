import type { RunRecord } from '../src/types/records.ts'
import { EARLY_HIT_MS } from '../src/games/aim/range/logic.ts'
import { minimumElapsedMs as numbersMinimum } from '../src/games/memory/numbers/logic.ts'
import { minimumElapsedMs as cupsMinimum } from '../src/games/focus/cups/logic.ts'
import { ALIGN_MS, hitWindow } from '../src/games/timing/basic/logic.ts'
import type { Difficulty } from '../src/games/timing/shared/common.ts'

const fixed: Record<string, number> = {
  'focus-flexibility': 20000,
  'speed-unity': 40000,
  'speed-unique': 40000,
  'speed-spam': 10000,
  'speed-rotation': 10000,
  'speed-alternate': 10000,
  'speed-compare': 15000,
  'aim-speed-aim': 15000,
  'aim-tracking': 15000,
  'aim-precision': 15000,
  'color-imposter': 30000,
}

// Called only after the registered original-version validator accepts a record.
// This is a consistency floor, not a human-performance threshold. Virtual score
// penalties are not wall time. Menu waiting and discarded retries only add age.
export function minimumRunDuration(record: RunRecord): number {
  const mode = record.difficultyId as Difficulty
  const version = record.scoringVersion
  const d = record.details as Record<string, unknown>
  const n = (key: string) => typeof d[key] === 'number' ? d[key] as number : 0
  let minimum = fixed[record.gameId] ?? 0
  if (record.gameId === 'aim-shot') minimum = (d.shots as { flightMs: number }[]).reduce((sum, s) => sum + s.flightMs, 0)
  if (record.gameId === 'physics-shot-advanced') minimum = n('elapsedMs')
  if (record.gameId.startsWith('reaction-')) {
    const rounds = d.rounds as { reactionMs: number }[]
    const wait = record.gameId === 'reaction-circles' ? { normal: 2000, hard: 1000, pieman: 500 }[mode]
      : record.gameId === 'reaction-sound' ? { normal: 1000, hard: 800, pieman: 1000 }[mode]
      : { normal: 1500, hard: 1000, pieman: 500 }[mode]
    // Sound reaction measurements can use audio output timestamps. Only the
    // mandatory scheduled wait is used for that game's wall-clock floor.
    minimum = rounds.length * wait + (record.gameId === 'reaction-sound' ? 0 : rounds.reduce((sum, r) => sum + r.reactionMs, 0))
  } else if (record.gameId === 'memory-numbers') {
    minimum = numbersMinimum(n('completedRounds'), mode, version, d.reason === 'cap') + n('automaticRounds') * 10000 + (d.reason === 'timeout' ? 10000 : 0)
  } else if (record.gameId === 'memory-grid') {
    minimum = n('cleared') * 4000 + (d.reason === 'complete' ? 0 : 3000)
  } else if (record.gameId === 'focus-jumble') {
    const finished = n('cleared') === 25
    minimum = (n('cleared') + (finished ? 0 : 1)) * (mode === 'pieman' ? 4000 : 3500) + (finished ? 0 : 1000)
  } else if (record.gameId === 'focus-cups') {
    minimum = cupsMinimum(n('wins'), mode, version, version >= 4 && n('wins') === (mode === 'normal' ? 75 : 70))
  } else if (record.gameId === 'focus-counting') {
    minimum = (n('cleared') + (d.reason === 'saturated' ? 0 : 1)) * 3000 + n('automaticRounds') * 5000 + (d.reason === 'timeout' ? 5000 : 0)
  } else if (record.gameId === 'color-replicate') {
    minimum = mode === 'normal' ? 15000 : 20000
  } else if (record.gameId === 'timing-basic') {
    minimum = (d.spawns as number[]).at(-1)! + ALIGN_MS + hitWindow(mode, version)
  } else if (record.gameId === 'timing-stopwatch') {
    minimum = (d.attempts as { stoppedMs: number; speed: number }[]).reduce((sum, a) => sum + a.stoppedMs / a.speed, 0)
  } else if (record.gameId === 'timing-metronome') {
    minimum = (d.clicks as number[]).at(-1)!
  }
  if (record.gameId === 'aim-range' && record.antiCheatVersion === 1 && version >= 2) minimum = Math.max(minimum, Math.max(0, (d.hitTargets as unknown[]).length - 1) * 500 + ((d.hitTargets as unknown[]).length > 0 && record.telemetry?.earlyHits === 0 ? EARLY_HIT_MS : 0))
  // These fields measure physical elapsed time, including review/memorization,
  // but exclude virtual penalties. Range can legitimately finish before 30s.
  minimum = Math.max(minimum, n('elapsedMs'), n('durationMs'), record.telemetry?.clicks?.at(-1) ?? 0)
  // Server timestamps have whole-millisecond resolution; do not round upward.
  return Math.floor(minimum)
}
