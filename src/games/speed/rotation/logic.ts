import type { Difficulty } from '../shared/grid.ts'
import { cappedScore, emptyRun, type RunState } from '../shared/run.ts'
import { metadata } from './metadata.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const maxPoints = { normal: 50, hard: 75, pieman: 100 } as const
export const DURATION = 10_000
export const MAX_FRAME_GAP = 100
export interface Point { x: number; y: number }
export interface State extends RunState { width: number; height: number; point: Point | null; lastAt: number; rotations: number; penaltyMs: number; reason: string; samples: { at: number; amount: number }[] }
export const initialState: State = { ...emptyRun, width: 0, height: 0, point: null, lastAt: 0, rotations: 0, penaltyMs: 0, reason: '', samples: [] }
export type Action = { type: 'difficulty'; difficulty: Difficulty } | { type: 'start' } | { type: 'hold'; now: number; point: Point; width: number; height: number } | { type: 'move'; now: number; point: Point } | { type: 'tick'; now: number } | { type: 'invalidate'; now: number; reason: string; force?: boolean } | { type: 'menu' }
export function penaltyPoints(penaltyMs: number, difficulty: Difficulty, version: number = SCORING_VERSION) {
  return difficulty === 'normal' ? 0 : penaltyMs / 1000 * (version !== 1 && difficulty === 'hard' ? 10 : 5)
}
export function score(rotations: number, penaltyMs: number, difficulty: Difficulty, version: number = SCORING_VERSION) {
  const multiplier = (version === 1 ? { normal: 2 / 3, hard: 1, pieman: 1.3 } : { normal: 3 / 5, hard: 1, pieman: 1.2 })[difficulty]
  return cappedScore(rotations * multiplier, maxPoints[difficulty], penaltyPoints(penaltyMs, difficulty, version))
}
export function clockwise(elapsedMs: number) { return Math.floor(elapsedMs / 2000) % 2 === 0 }
export function unsafe(point: Point, width: number, height: number) {
  const size = Math.min(width, height)
  const border = size * 0.05
  return point.x <= border || point.y <= border || point.x >= width - border || point.y >= height - border
    || Math.hypot(point.x - width / 2, point.y - height / 2) <= size * 0.1
}
// Integrate a straight pointer segment through both red regions, including crossings
// that happen between events. Stationary frames use the same calculation.
export function unsafeFraction(a: Point, b: Point, width: number, height: number) {
  const times = [0, 1]
  const dx = b.x - a.x
  const dy = b.y - a.y
  const size = Math.min(width, height)
  const border = size * 0.05
  if (dx !== 0) for (const x of [border, width - border]) times.push((x - a.x) / dx)
  if (dy !== 0) for (const y of [border, height - border]) times.push((y - a.y) / dy)
  const ox = a.x - width / 2
  const oy = a.y - height / 2
  const aa = dx * dx + dy * dy
  const bb = 2 * (ox * dx + oy * dy)
  const cc = ox * ox + oy * oy - (size * 0.1) ** 2
  const discriminant = bb * bb - 4 * aa * cc
  if (aa > 0 && discriminant >= 0) times.push((-bb - Math.sqrt(discriminant)) / (2 * aa), (-bb + Math.sqrt(discriminant)) / (2 * aa))
  const sorted = [...new Set(times.filter((t) => t >= 0 && t <= 1))].sort((a, b) => a - b)
  let fraction = 0
  for (let i = 1; i < sorted.length; i++) {
    const mid = (sorted[i] + sorted[i - 1]) / 2
    if (unsafe({ x: a.x + mid * dx, y: a.y + mid * dy }, width, height)) fraction += sorted[i] - sorted[i - 1]
  }
  return fraction
}
export function angleDelta(a: Point, b: Point, width: number, height: number) {
  const ax = a.x - width / 2, ay = a.y - height / 2
  const bx = b.x - width / 2, by = b.y - height / 2
  if (Math.hypot(ax, ay) < 0.5 || Math.hypot(bx, by) < 0.5) return 0
  let delta = Math.atan2(by, bx) - Math.atan2(ay, ax)
  if (delta > Math.PI) delta -= 2 * Math.PI
  if (delta < -Math.PI) delta += 2 * Math.PI
  return delta
}
function advance(state: State, now: number, point: Point): State {
  const end = Math.max(state.lastAt, Math.min(now, state.startedAt + DURATION))
  const dt = Math.max(0, end - state.lastAt)
  const startElapsed = state.lastAt - state.startedAt
  const elapsedMs = Math.max(state.elapsedMs, end - state.startedAt)
  // Clip movement at the deadline; no post-deadline angular travel is awarded.
  const fraction = now > state.lastAt ? dt / (now - state.lastAt) : 1
  const clipped = { x: state.point!.x + (point.x - state.point!.x) * fraction, y: state.point!.y + (point.y - state.point!.y) * fraction }
  const delta = angleDelta(state.point!, clipped, state.width, state.height)
  let accepted = Math.abs(delta) / (Math.PI * 2)
  if (state.difficulty === 'pieman') {
    let correctMs = 0
    for (let start = startElapsed; start < elapsedMs;) {
      const end = Math.min(elapsedMs, (Math.floor(start / 2000) + 1) * 2000)
      if ((delta >= 0) === clockwise(start)) correctMs += end - start
      start = end
    }
    accepted *= dt > 0 ? correctMs / dt : Number((delta >= 0) === clockwise(elapsedMs))
  }
  const penaltyMs = state.penaltyMs + (state.difficulty === 'normal' ? 0 : dt * unsafeFraction(state.point!, clipped, state.width, state.height))
  const samples = [...state.samples.filter((sample) => sample.at > end - 1000), { at: end, amount: accepted }]
  return { ...state, point: clipped, lastAt: end, elapsedMs, rotations: state.rotations + accepted, penaltyMs, samples, phase: elapsedMs >= DURATION ? 'final' : 'active' }
}
export function rotationsPerSecond(state: State) { return state.samples.reduce((sum, sample) => sum + sample.amount, 0) / Math.max(0.001, Math.min(1, state.elapsedMs / 1000)) }
export function transition(state: State, action: Action): State {
  if (action.type === 'menu') return { ...initialState, difficulty: state.difficulty }
  if (action.type === 'difficulty') return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
  if (action.type === 'start') return { ...initialState, difficulty: state.difficulty, phase: 'ready' }
  if (action.type === 'hold') return state.phase === 'ready' && action.width > 0 && action.height > 0 ? { ...state, phase: 'active', startedAt: action.now, lastAt: action.now, width: action.width, height: action.height, point: action.point } : state
  if (state.phase !== 'active') return state
  const next = advance(state, action.now, action.type === 'move' ? action.point : state.point!)
  if (action.type === 'invalidate' && (next.phase !== 'final' || action.force)) return { ...next, phase: 'invalid', reason: action.reason }
  return next
}
export const descriptions = { normal: 'Click/Press and drag circles as fast as possible. Any direction works.', hard: 'That excuse of a circle won\'t cut it.', pieman: 'ku kuru kuru kurukuru~' }
