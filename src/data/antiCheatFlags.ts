import type { RunRecord } from '../types/records.ts'
import type { RunFlag } from './runFlags.ts'

export const range = (values: readonly number[]) => values.length >= 2 ? Math.max(...values) - Math.min(...values) : Infinity
export function deviation(values: readonly number[]) {
  if (values.length === 0) return Infinity
  // Center first to avoid cancellation with large raw clock timestamps.
  const shifted = values.map(v => v - values[0])
  const mean = shifted.reduce((a, b) => a + b, 0) / shifted.length
  return Math.sqrt(shifted.reduce((sum, v) => sum + (v - mean) ** 2, 0) / shifted.length)
}
export function quartile(values: readonly number[], fraction: number) {
  const sorted = [...values].sort((a, b) => a - b)
  const at = (sorted.length - 1) * fraction
  const lower = Math.floor(at)
  return sorted[lower] + (sorted[Math.ceil(at)] - sorted[lower]) * (at - lower)
}
export function behavioralFlags(r: RunRecord): RunFlag[] {
  if (r.antiCheatVersion !== 1) return []
  const flags = new Set<RunFlag>()
  const flag = (condition: boolean, severity: RunFlag) => { if (condition) flags.add(severity) }
  const mode = r.difficultyId
  const d = r.details as Record<string, unknown>
  const e = r.telemetry ?? {}
  const clicks = e.clicks ?? []
  const dt = clicks.slice(1).map((v, i) => v - clicks[i])
  const count = (limit: number, inclusive = false) => dt.filter(v => inclusive ? v <= limit : v < limit).length
  if (['speed-spam', 'speed-alternate'].includes(r.gameId) && r.score >= 20 && (e.presses?.length ?? 0) >= 2) {
    const bins = new Map<number, number>()
    for (const [, duration] of e.presses!) {
      const bin = Math.floor(duration / 10)
      bins.set(bin, (bins.get(bin) ?? 0) + 1)
    }
    const counts = [...bins.values()].sort((a, b) => b - a)
    const first = counts[0]
    const second = counts[1] ?? 0
    flag(first * 10 >= second * 17, 'suspicious')
    flag(first >= second * 2, 'likely-cheated')
  }
  if (r.gameId.startsWith('reaction-')) {
    const rounds = d.rounds as { reactionMs: number; penaltyPoints: number }[]
    const times = rounds.map(v => v.reactionMs)
    const average = times.reduce((a, b) => a + b, 0) / times.length
    const below = (ms: number, inclusive = false) => times.filter(v => inclusive ? v <= ms : v < ms).length
    if (rounds.every(v => v.penaltyPoints === 0)) {
      flag(range(times) <= 8, 'suspicious')
      flag(range(times) <= 5, 'likely-cheated')
    }
    if (r.gameId === 'reaction-sound') {
      flag(average < (mode === 'normal' ? 90 : 110) || below(50) >= 3 || below(80) >= 4, 'suspicious')
      flag(average < (mode === 'normal' ? 75 : 85) || below(95) === 5 || below(80) >= 4, 'likely-cheated')
    } else if (r.gameId === 'reaction-grid') {
      flag(mode === 'normal' ? average < 140 || below(70) >= 3 || below(130) >= 4 : average < 150 && Math.max(...times) <= 200 || below(140) >= 3, 'suspicious')
      flag(mode === 'normal' ? average < 110 || below(140, true) === 5 || below(100) >= 4 : average < 110 || below(130) >= 4, 'likely-cheated')
    } else {
      flag(mode === 'normal' ? average < 110 || below(50) >= 3 || below(100) >= 4 : average < 150 && Math.max(...times) <= 200 || below(110) >= 3, 'suspicious')
      flag(mode === 'normal' ? average < 90 || below(110, true) === 5 || below(75) >= 4 : average < 120 || below(100) >= 4, 'likely-cheated')
    }
  }
  if (r.gameId === 'speed-match-pairs' || r.gameId === 'speed-match-remove') {
    const average = Number(d.elapsedMs) / Number(d.pairsMatched ?? d.removed)
    flag(r.gameId === 'speed-match-pairs' ? average < 160 : average <= 300, 'suspicious')
    flag(r.gameId === 'speed-match-pairs' ? average < 120 : average <= 200, 'likely-cheated')
    if (r.gameId === 'speed-match-remove' && (e.matches?.length ?? 0) >= 4) {
      flag(e.matches![3] < 1000, 'suspicious')
      flag(e.matches![3] < 500, 'likely-cheated')
    }
  }
  if (r.gameId === 'speed-spam') {
    flag(r.score > 45 && range(dt) < 11, 'suspicious')
    flag(r.score > 45 && range(dt) < 6, 'likely-cheated')
    // The first input starts the ten-second run; menu/ready waiting is excluded.
    const idle = clicks.length > 0 && Math.max(...dt, clicks[0] + 10000 - clicks.at(-1)!) >= 2000
    flag(r.score >= 30 && idle, 'suspicious')
    flag(r.score >= 40 && idle, 'likely-cheated')
    if (mode === 'normal') {
      flag(r.score === 50 && dt.length > 0 && Math.max(...dt) <= 50 || clicks.length >= 195 && clicks[194] - clicks[4] < 3000 || count(15, true) >= 40, 'suspicious')
      flag(clicks.length >= 195 && clicks[194] - clicks[4] < 2000 || count(10, true) >= 40, 'likely-cheated')
    } else if (mode === 'hard') {
      flag(r.score >= 30 && e.incorrect! <= 5, 'suspicious')
      flag(r.score >= 30 && e.incorrect! <= 1, 'likely-cheated')
      flag(r.score >= 30 && count(50) > 20, 'suspicious')
      flag(r.score >= 30 && count(30) > 20, 'likely-cheated')
    } else {
      flag(r.score >= 30 && (e.incorrect! <= 5 || e.incorrect! > 50), 'suspicious')
      flag(r.score >= 40 && (e.incorrect! <= 2 || e.incorrect! > 50), 'likely-cheated')
    }
  }
  if (r.gameId === 'speed-rotation') {
    const samples = e.rotation ?? []
    const minimum: number[] = []
    const maximum: number[] = []
    let minHead = 0
    let maxHead = 0
    let left = 0
    let fast11: number | null = null
    let fast12: number | null = null
    for (const [i, sample] of samples.entries()) {
      while (minimum.length > minHead && samples[minimum.at(-1)!][1] >= sample[1]) minimum.pop()
      while (maximum.length > maxHead && samples[maximum.at(-1)!][1] <= sample[1]) maximum.pop()
      minimum.push(i)
      maximum.push(i)
      while (samples[maximum[maxHead]][1] - samples[minimum[minHead]][1] > 0.4) {
        left++
        if (minimum[minHead] < left) minHead++
        if (maximum[maxHead] < left) maxHead++
      }
      flag(r.score > 30 && sample[0] - samples[left][0] >= 3000, 'suspicious')
      flag(r.score > 30 && sample[0] - samples[left][0] >= 5000, 'likely-cheated')
      fast11 = sample[1] > 11 ? fast11 ?? sample[0] : null
      fast12 = sample[1] > 12 ? fast12 ?? sample[0] : null
      flag(fast11 !== null && sample[0] - fast11 >= 2000, 'suspicious')
      flag(fast12 !== null && sample[0] - fast12 >= 4000, 'likely-cheated')
    }
  }
  if (['speed-alternate', 'speed-compare'].includes(r.gameId)) {
    flag(r.score > 30 && (e.positions?.length ?? 10) < 10, 'likely-cheated')
    if (r.gameId === 'speed-alternate' && mode === 'pieman') {
      flag(r.score > 60 && e.pairsSame === true, 'suspicious')
      flag(count(10, true) >= 40 || dt.length >= 1 && quartile(dt, 0.75) - quartile(dt, 0.25) < 40, 'likely-cheated')
    }
  }
  if (r.gameId.startsWith('aim-') && !['aim-tracking', 'aim-shot'].includes(r.gameId)) {
    flag(clicks.length >= 10 && range(dt) < 25, 'suspicious')
    flag(clicks.length >= 10 && range(dt) < 15, 'likely-cheated')
    if (e.center && e.center[1] > 0) {
      flag(e.center[0] / e.center[1] > 0.5, 'suspicious')
      flag(e.center[0] / e.center[1] >= 0.75, 'likely-cheated')
    }
    if (r.gameId === 'aim-range') {
      flag(e.earlyHits! >= 5, 'suspicious')
      flag(e.earlyHits! >= 8, 'likely-cheated')
    }
  }
  if (r.gameId === 'aim-tracking' && e.tracking && Math.abs(e.tracking[1] - 15000) < 1e-7) {
    flag(e.tracking[0] / e.tracking[1] < 0.4, 'suspicious')
    flag(e.tracking[0] / e.tracking[1] < 0.3, 'likely-cheated')
  }
  if (r.gameId === 'memory-numbers') {
    flag(r.score === { normal: 109, hard: 132, pieman: 165 }[mode as 'normal'], 'suspicious')
    const typing = (e.typing ?? []).filter(row => row[0] > 5)
    flag(Number(d.completedRounds) >= 10 && typing.length > 0 && typing.reduce((sum, row) => sum + row[1], 0) / typing.length < 500, 'likely-cheated')
  }
  if (r.gameId === 'memory-position') {
    const cps = clicks.length > 1 ? (clicks.length - 1) * 1000 / (clicks.at(-1)! - clicks[0]) : 0
    flag(r.score > { normal: 46, hard: 85, pieman: 110 }[mode as 'normal'] && cps >= 7, 'likely-cheated')
  }
  if (r.gameId === 'memory-grid') {
    const boards = e.grids ?? []
    flag(Number(d.cleared) >= 10 && d.reason !== 'complete' && boards.length >= 3 && boards.slice(-3).every(b => b[1] >= 2000), 'suspicious')
    flag(boards.some(b => b[0] > 10 && b[2] > 1 && (b[2] - 1) * 1000 / b[3] > 15), 'likely-cheated')
  }
  if (r.gameId === 'memory-absolution') {
    flag(mode !== 'normal' && e.recallMs! < (mode === 'hard' ? 1000 : 3000) && Number(d.mistakes) < (mode === 'hard' ? 2 : 4), 'suspicious')
    flag(mode !== 'normal' && e.recallMs! < (mode === 'hard' ? 1000 : 2000) && d.mistakes === 0 || mode === 'pieman' && range(dt) < 200, 'likely-cheated')
  }
  if (r.gameId === 'focus-cups') {
    const answers = e.answers ?? []
    flag(answers.some((row, i) => i >= 2 && row[0] > 17 && answers.slice(i - 2, i + 1).every(a => a[0] > 15 && a[1] > 10000)), 'suspicious')
  }
  if (r.gameId === 'focus-flexibility' && r.score >= 20) {
    const attempts = d.attempts as { responseMs: number; position: [number, number] }[]
    const positions = new Set(attempts.map(a => JSON.stringify(a.position)))
    flag(positions.size <= 4, 'likely-cheated')
    for (let i = 9; i < attempts.length; i++) {
      const average = attempts.slice(i - 9, i + 1).reduce((sum, a) => sum + a.responseMs, 0) / 10
      flag(average < 120, 'likely-cheated')
      flag(average < 150, 'suspicious')
    }
  }
  if (r.gameId === 'color-imposter') {
    if (r.score > 30) {
      flag(range(dt) < 250, 'suspicious')
      flag(range(dt) < 100 || !!e.center && e.center[1] > 0 && e.center[0] / e.center[1] > 0.75, 'likely-cheated')
    }
    const boards = e.boards ?? []
    flag(boards.some((row, i) => i >= 2 && boards.slice(i - 2, i + 1).every(b => b[1] <= 10) && row[0] - (boards[i - 3]?.[0] ?? 0) <= 500), 'likely-cheated')
  }
  if (['color-replicate', 'color-mixing'].includes(r.gameId) && r.impure) {
    const max = (r.gameId === 'color-replicate' ? [75, 125, 175] : [75, 125, 200])[['normal', 'hard', 'pieman'].indexOf(mode)]
    flag(r.score >= max * (r.gameId === 'color-replicate' ? 0.9 : 0.6), 'suspicious')
    flag(r.score >= max * (r.gameId === 'color-replicate' ? 0.95 : 0.85), 'likely-cheated')
  }
  if (r.gameId.startsWith('timing-')) {
    flag(deviation(clicks) < 4, 'suspicious')
    flag(deviation(clicks) <= 3, 'likely-cheated')
    if (r.gameId === 'timing-stopwatch') {
      const attempts = d.attempts as { errorMs: number }[]
      const error = attempts.reduce((sum, a) => sum + Math.abs(a.errorMs), 0) / attempts.length
      flag(mode === 'hard' && error < 5, 'suspicious')
      flag(mode !== 'normal' && error < 3, 'likely-cheated')
    }
  }
  return (['likely-cheated', 'suspicious', 'impure'] as RunFlag[]).filter(v => flags.has(v))
}
