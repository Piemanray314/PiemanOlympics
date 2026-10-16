import { metadata } from './metadata.ts'
import { contains, hits, landscape, spawn, type Area, type Circle, type Point } from '../shared/geometry.ts'
import { emptyRun, finishTimed, runningScore, type Difficulty, type RunState } from '../shared/run.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const DURATION = 15_000
export const config = { normal: { count: 3, divisor: 2.2, cap: 50 }, hard: { count: 2, divisor: 1.8, cap: 75 }, pieman: { count: 2, divisor: 1.2, cap: 100 } } as const
export const descriptions = { normal: '3 circles will appear on screen. Clicking them will spawn new ones. Click as many as possible!', hard: 'Inventory runs low, so only 2 circles.', pieman: 'They\'re a little shy too :P' }
export interface Target extends Circle { born: number }
export interface State extends RunState { centerHits: number; area: Area; targets: Target[]; hitCount: number; misses: number }
export const initialState: State = { ...emptyRun, centerHits: 0, area: landscape, targets: [], hitCount: 0, misses: 0 }
export type Action = { type: 'difficulty'; difficulty: Difficulty } | { type: 'start'; now: number; area: Area; random?: () => number }
  | { type: 'input'; now: number; point: Point; random?: () => number } | { type: 'tick'; now: number; random?: () => number } | { type: 'invalidate' } | { type: 'menu' }
export function currentScore(hitCount: number, misses: number, difficulty: Difficulty) { return runningScore(hitCount / config[difficulty].divisor, config[difficulty].cap, misses * 0.5) }
export function score(hitCount: number, misses: number, difficulty: Difficulty) { return Math.max(0, currentScore(hitCount, misses, difficulty)) }
export function visibleTarget(target: Target, elapsedMs: number, difficulty: Difficulty): Circle {
  return { ...target, radius: difficulty === 'pieman' ? target.radius * Math.max(0, 1 - (elapsedMs - target.born) / 1000) : target.radius }
}
export function transition(state: State, action: Action): State {
  if (action.type === 'menu') return { ...initialState, difficulty: state.difficulty }
  if (action.type === 'difficulty') return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
  if (action.type === 'invalidate') return ['active', 'ready'].includes(state.phase) ? { ...state, phase: 'invalid', reason: 'The play area changed size or orientation. Retry with fresh targets.' } : state
  if (action.type === 'start') return { ...initialState, difficulty: state.difficulty, phase: 'active', startedAt: action.now, area: action.area,
    targets: Array.from({ length: config[state.difficulty].count }, () => ({ ...spawn(1 / 6, action.area, action.random), born: 0 })) }
  let next = finishTimed(state, action.now, DURATION)
  if (next.phase !== 'active') return next
  if (next.difficulty === 'pieman') next = { ...next, targets: next.targets.map(target => next.elapsedMs - target.born >= 1000
    ? { ...spawn(1 / 6, next.area, action.random), born: target.born + Math.floor((next.elapsedMs - target.born) / 1000) * 1000 } : target) }
  if (action.type === 'tick' || !contains(action.point, next.area)) return next
  const index = next.targets.findIndex(target => hits(action.point, visibleTarget(target, next.elapsedMs, next.difficulty)))
  if (index < 0) return { ...next, misses: next.misses + 1 }
  return { ...next, hitCount: next.hitCount + 1, centerHits: next.centerHits + Number(Math.hypot(action.point.x - next.targets[index].x, action.point.y - next.targets[index].y) <= visibleTarget(next.targets[index], next.elapsedMs, next.difficulty).radius / 4), targets: next.targets.map((target, i) => i === index ? { ...spawn(1 / 6, next.area, action.random), born: next.elapsedMs } : target) }
}

