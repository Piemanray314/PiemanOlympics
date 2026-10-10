import type { CircleIndex, Difficulty } from './logic.ts'

export const distractorColors = ['light-blue', 'white', 'yellow', 'lime', 'pink'] as const
export interface Circle { x: number; y: number; radius: number; color: 'red' | typeof distractorColors[number] }
export interface Spawn { delayMs: number; circles: Circle[] }
export interface RoundSchedule { spawns: Spawn[]; targetCircle: CircleIndex }

export function circleAtPoint(x: number, y: number, circles: readonly Circle[]): CircleIndex | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null
  const hits = circles.map((circle) => Math.hypot(x - circle.x, y - circle.y) <= circle.radius)
  // A shared tangent point belongs to red, so the partner cannot block it.
  const red = circles.findIndex((circle, i) => hits[i] && circle.color === 'red')
  const index = red >= 0 ? red : hits.findIndex(Boolean)
  return index < 0 ? null : index as CircleIndex
}

function positions(width: number, height: number, pair: boolean, random: () => number): Circle[] {
  const radius = height / 5
  const make = (): Circle => ({ x: radius + random() * (width - 2 * radius), y: radius + random() * (height - 2 * radius), radius, color: 'white' })
  const first = make()
  if (!pair) return [first]
  for (let i = 0; i < 128; i++) {
    const second = make()
    if (Math.hypot(first.x - second.x, first.y - second.y) >= 2 * radius) return [first, second]
  }
  // Guaranteed enclosed, non-overlapping fallback even on narrow screens.
  first.y = radius
  const second = make()
  second.y = height - radius
  return [first, second]
}

export function generateSchedule(mode: Difficulty, width: number, height: number, random: () => number = Math.random): RoundSchedule {
  if (![width, height].every(Number.isFinite) || height <= 0 || width < height * 2 / 5) throw new Error('Playfield must fit the specified circle diameter')
  const count = mode === 'normal' ? 2 + Math.floor(random() * 4) : 1 + Math.floor(random() * (mode === 'hard' ? 6 : 9))
  const targetCircle = (mode === 'pieman' ? Math.floor(random() * 2) : 0) as CircleIndex
  const spawns = Array.from({ length: count }, (_, i) => {
    const delayMs = mode === 'pieman' ? 500 + random() * 500 : 1000
    const circles = positions(width, height, mode === 'pieman', random)
    circles.forEach((circle, index) => {
      circle.color = i === count - 1 && index === targetCircle ? 'red'
        : mode === 'normal' ? 'white' : distractorColors[Math.floor(random() * distractorColors.length)]
    })
    return { delayMs, circles }
  })
  return { spawns, targetCircle }
}

export interface FrameClock {
  now: () => number
  request: (callback: (timestamp: number) => void) => number
  cancel: (id: number) => void
}

export function executeSchedule(schedule: RoundSchedule, clock: FrameClock, paint: (circles: readonly Circle[]) => void, onRed: (now: number, circle: CircleIndex) => void): () => void {
  let index = 0
  let deadline = clock.now() + schedule.spawns[0].delayMs
  let frame = 0
  let cancelled = false
  function tick() {
    if (cancelled) return
    const now = clock.now()
    if (now >= deadline) {
      const spawn = schedule.spawns[index++]
      paint(spawn.circles)
      const onset = clock.now()
      if (index === schedule.spawns.length) {
        onRed(onset, schedule.targetCircle)
        return
      }
      // Each set remains visible for its interval, even after a delayed frame.
      deadline = onset + schedule.spawns[index].delayMs
    }
    frame = clock.request(tick)
  }
  paint([])
  frame = clock.request(tick)
  return () => { cancelled = true; clock.cancel(frame) }
}
