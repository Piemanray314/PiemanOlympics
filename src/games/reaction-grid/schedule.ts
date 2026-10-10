import type { Difficulty, Quadrant } from './logic.ts'

// Kept game-local so Grid can be removed or changed independently of Simple.
export const distractorColors = ['light-blue', 'white', 'yellow', 'lime', 'pink'] as const
export type CellColor = 'blue' | 'red' | typeof distractorColors[number]
export type GridColors = readonly [CellColor, CellColor, CellColor, CellColor]
export const blueGrid: GridColors = ['blue', 'blue', 'blue', 'blue']
export interface RoundSchedule {
  redMs: number
  targetQuadrant: Quadrant
  redColors: GridColors
  distractors: { atMs: number; colors: GridColors }[]
}

function shuffledColors(random: () => number): [CellColor, CellColor, CellColor, CellColor] {
  const pool: CellColor[] = [...distractorColors]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const temp = pool[i]
    pool[i] = pool[j]
    pool[j] = temp
  }
  return [pool[0], pool[1], pool[2], pool[3]]
}

export function generateSchedule(mode: Difficulty, random: () => number = Math.random): RoundSchedule {
  const redSeconds = mode === 'normal' ? 1.5 + random() * 4.5 : mode === 'hard' ? 1 + random() * 5 : 0.5 + random() * 7.5
  const redMs = redSeconds * 1000
  // Pieman uses Simple's Hard count, not Simple's Pieman count.
  const maxN = mode === 'pieman' ? Math.floor((redSeconds + 1) / 2) : 0
  const n = mode === 'pieman' ? Math.floor(random() * (maxN + 1)) : 0
  let partitions: number[]
  let attempts = 0
  do {
    partitions = Array.from({ length: n }, () => random() * redMs).sort((a, b) => a - b)
    attempts++
    if (attempts >= 128) {
      // Uniform valid-set fallback avoids unbounded rerolls near a 1s wait.
      const slack = Math.max(0, redMs - (n + 1) * 500)
      partitions = Array.from({ length: n }, () => random() * slack).sort((a, b) => a - b)
        .map((time, i) => time + (i + 1) * 500)
      break
    }
  } while (partitions.some((time, i) => time - (i > 0 ? partitions[i - 1] : 0) < 500 || redMs - time < 500))
  const distractors = partitions.map((atMs) => ({ atMs, colors: shuffledColors(random) }))
  const targetQuadrant = Math.floor(random() * 4) as Quadrant
  const redColors: [CellColor, CellColor, CellColor, CellColor] = mode === 'normal' ? [...blueGrid] : shuffledColors(random)
  redColors[targetQuadrant] = 'red'
  return { redMs, targetQuadrant, redColors, distractors }
}

export interface FrameClock {
  now: () => number
  request: (callback: (timestamp: number) => void) => number
  cancel: (id: number) => void
}

export function executeSchedule(schedule: RoundSchedule, clock: FrameClock, paint: (colors: GridColors) => void, onRed: (now: number, quadrant: Quadrant) => void): () => void {
  const startedAt = clock.now()
  let index = 0
  let frame = 0
  let cancelled = false
  let lastPaintAt = startedAt
  let pending: GridColors | undefined
  function tick() {
    if (cancelled) return
    const now = clock.now()
    const elapsed = now - startedAt
    if (elapsed >= schedule.redMs) {
      paint(schedule.redColors)
      onRed(clock.now(), schedule.targetQuadrant)
      return
    }
    while (index < schedule.distractors.length && schedule.distractors[index].atMs <= elapsed) pending = schedule.distractors[index++].colors
    if (pending && now - lastPaintAt >= 500 && schedule.redMs - elapsed >= 500) {
      paint(pending)
      lastPaintAt = clock.now()
      pending = undefined
    }
    frame = clock.request(tick)
  }
  paint(blueGrid)
  lastPaintAt = clock.now()
  frame = clock.request(tick)
  return () => { cancelled = true; clock.cancel(frame) }
}
