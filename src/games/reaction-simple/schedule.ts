import type { Difficulty } from './logic.ts'

export const distractorColors = ['light-blue', 'white', 'yellow', 'lime', 'pink'] as const
export type SurfaceColor = 'blue' | 'red' | typeof distractorColors[number]
export interface RoundSchedule { redMs: number; distractors: { atMs: number; color: SurfaceColor }[]; minVisibleGapMs?: number }

export function generateSchedule(mode: Difficulty, random: () => number = Math.random): RoundSchedule {
  const redSeconds = mode === 'normal' ? 1.5 + random() * 4.5 : mode === 'pieman' ? 0.5 + random() * 7.5 : 1 + random() * 5
  const maxN = mode === 'normal' ? 0 : mode === 'hard' ? Math.floor((redSeconds + 1) / 2) : Math.floor(redSeconds)
  const n = mode === 'normal' ? 0 : Math.floor(random() * (maxN + 1))
  const redMs = redSeconds * 1000
  let partitions: number[]
  let attempts = 0
  do {
    partitions = Array.from({ length: n }, () => random() * redMs).sort((a, b) => a - b)
    attempts++
    if (mode === 'hard' && attempts >= 128) {
      // Sampling the remaining slack gives the same uniform valid-set distribution
      // as rejection sampling, without hanging near the one-second boundary.
      const slack = Math.max(0, redMs - (n + 1) * 500)
      partitions = Array.from({ length: n }, () => random() * slack).sort((a, b) => a - b)
        .map((time, i) => time + (i + 1) * 500)
      break
    }
  } while (mode === 'hard' && partitions.some((time, i) => time - (i > 0 ? partitions[i - 1] : 0) < 500 || redMs - time < 500))
  let previous: SurfaceColor = 'blue'
  const distractors = partitions.map((atMs) => {
    const choices = distractorColors.filter((color) => color !== previous)
    const color = choices[Math.floor(random() * choices.length)]
    previous = color
    return { atMs, color }
  })
  return { redMs, distractors, minVisibleGapMs: mode === 'hard' ? 500 : 0 }
}

export interface FrameClock {
  now: () => number
  request: (callback: (timestamp: number) => void) => number
  cancel: (id: number) => void
}

// One frame loop per round: no recurring random timers or deadline resets.
export function executeSchedule(schedule: RoundSchedule, clock: FrameClock, paint: (color: SurfaceColor) => void, onRed: (now: number) => void): () => void {
  const startedAt = clock.now()
  let index = 0
  let frame = 0
  let cancelled = false
  let lastPaintAt = startedAt
  let pendingColor: SurfaceColor | undefined
  function tick() {
    if (cancelled) return
    const now = clock.now()
    const elapsed = now - startedAt
    if (elapsed >= schedule.redMs) {
      // Set the DOM surface before registering onset for this rendering opportunity.
      paint('red')
      onRed(clock.now())
      return
    }
    while (index < schedule.distractors.length && schedule.distractors[index].atMs <= elapsed) {
      pendingColor = schedule.distractors[index++].color
    }
    const gap = schedule.minVisibleGapMs ?? 0
    if (pendingColor && now - lastPaintAt >= gap && schedule.redMs - elapsed >= gap) {
      paint(pendingColor)
      lastPaintAt = clock.now()
      pendingColor = undefined
    }
    frame = clock.request(tick)
  }
  paint('blue')
  lastPaintAt = clock.now()
  frame = clock.request(tick)
  return () => { cancelled = true; clock.cancel(frame) }
}
