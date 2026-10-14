import { metadata } from './metadata.ts'
import { contains, hits, landscape, spawn, type Area, type Circle, type Point } from '../shared/geometry.ts'
import { elapsed, emptyRun, roundScore, type Difficulty, type RunState } from '../shared/run.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const DURATION = 15_000
export const maxPoints = { normal: 45, hard: 65, pieman: 85 } as const
export const descriptions = { normal: 'Keep your cursor over the red ball. It will speed up over time.', hard: 'The path is no longer linear.', pieman: 'And now it\'s lost. Great.' }
export interface State extends RunState { distanceIntegral: number; trackedMs: number; area: Area; target: Circle; heading: number; pointer: Point | null; onTargetMs: number; nextFlip: number }
export const initialState: State = { ...emptyRun, distanceIntegral: 0, trackedMs: 0, area: landscape, target: { x: 0.75, y: 0.5, radius: 1 / 8 }, heading: Math.PI / 4, pointer: null, onTargetMs: 0, nextFlip: Infinity }
export type Action = { type: 'difficulty'; difficulty: Difficulty } | { type: 'start'; area: Area; random?: () => number }
  | { type: 'input'; now: number; point: Point; random?: () => number } | { type: 'pointer'; now: number; point: Point | null; random?: () => number }
  | { type: 'tick'; now: number; random?: () => number } | { type: 'invalidate' } | { type: 'menu' }
export function score(onTargetMs: number, difficulty: Difficulty) { return roundScore(maxPoints[difficulty] * onTargetMs / DURATION, maxPoints[difficulty]) }
export function currentPoints(state: State) { return roundScore(maxPoints[state.difficulty], maxPoints[state.difficulty], maxPoints[state.difficulty] * (state.elapsedMs - state.onTargetMs) / DURATION) }
// Integrate in fixed 5ms steps, split at pointer/flip/deadline boundaries.
// Logical distances never depend on pixels; delayed frames catch up to the deadline.
export function advance(state: State, now: number, random: () => number = Math.random): State {
  if (state.phase !== 'active') return state
  const end = elapsed(state, now, DURATION)
  let at = state.elapsedMs
  let heading = state.heading
  let nextFlip = state.nextFlip
  let target = { ...state.target }
  let onTargetMs = state.onTargetMs
  let distanceIntegral = state.distanceIntegral
  let trackedMs = state.trackedMs
  while (at < end) {
    if (at >= nextFlip) { heading += Math.PI; nextFlip = at + 500 + random() * 2000 }
    const step = Math.min(5 - at % 5, end - at, nextFlip - at)
    const mid = at + step / 2
    const sway = state.difficulty === 'normal' ? 0 : Math.PI / 18 * Math.sin(2 * Math.PI * mid / 1000)
    const direction = heading + sway
    const distance = step / 1000 * (1 + mid / DURATION)
    const dx = Math.cos(direction) * distance
    const dy = Math.sin(direction) * distance
    if (state.pointer) {
      distanceIntegral += step * Math.hypot(state.pointer.x - target.x - dx / 2, state.pointer.y - target.y - dy / 2) / target.radius
      trackedMs += step
    }
    if (state.pointer && hits(state.pointer, { ...target, x: target.x + dx / 2, y: target.y + dy / 2 })) onTargetMs += step
    let x = target.x + dx
    let y = target.y + dy
    let reflectX = false
    let reflectY = false
    if (x < target.radius) { x = 2 * target.radius - x; reflectX = true }
    if (x > state.area.width - target.radius) { x = 2 * (state.area.width - target.radius) - x; reflectX = true }
    if (y < target.radius) { y = 2 * target.radius - y; reflectY = true }
    if (y > state.area.height - target.radius) { y = 2 * (state.area.height - target.radius) - y; reflectY = true }
    if (reflectX || reflectY) {
      let reflected = direction
      if (reflectX) reflected = Math.PI - reflected
      if (reflectY) reflected = -reflected
      heading = reflected - sway
    }
    target = { ...target, x, y }
    at += step
  }
  return { ...state, target, heading, nextFlip, onTargetMs, distanceIntegral, trackedMs, elapsedMs: end, phase: end >= DURATION ? 'final' : 'active' }
}
export function transition(state: State, action: Action): State {
  if (action.type === 'menu') return { ...initialState, difficulty: state.difficulty }
  if (action.type === 'difficulty') return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
  if (action.type === 'invalidate') return ['ready', 'active'].includes(state.phase) ? { ...state, phase: 'invalid', reason: 'The play area changed size or orientation. Retry with a fresh target.' } : state
  const random = action.random ?? Math.random
  if (action.type === 'start') return { ...initialState, difficulty: state.difficulty, phase: 'ready', area: action.area, target: spawn(1 / 8, action.area, random), heading: Math.PI / 4 + Math.floor(random() * 4) * Math.PI / 2 }
  if (state.phase === 'ready' && action.type === 'input' && hits(action.point, state.target)) return { ...state, phase: 'active', startedAt: action.now, pointer: action.point, nextFlip: state.difficulty === 'pieman' ? 500 + random() * 2000 : Infinity }
  const next = advance(state, action.now, random)
  if (next.phase !== 'active' || action.type === 'tick') return next
  return { ...next, pointer: action.point && contains(action.point, next.area) ? action.point : null }
}

