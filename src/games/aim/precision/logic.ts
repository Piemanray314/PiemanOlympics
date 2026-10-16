import { metadata } from './metadata.ts'
import { contains, hits, landscape, spawn, type Area, type Circle, type Point } from '../shared/geometry.ts'
import { emptyRun, finishTimed, runningScore, type Difficulty, type RunState } from '../shared/run.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const DURATION = 15_000
export const config = { normal: { radius: 1 / 40, award: 2, penalty: 4, cap: 50 }, hard: { radius: 1 / 75, award: 3, penalty: 7, cap: 80 }, pieman: { radius: 1 / 125, award: 5, penalty: 10, cap: 120 } } as const
export const descriptions = { normal: 'Click the tiny circle as much as possible before time runs out!', hard: 'Did I say tiny? I meant miniscule.', pieman: 'I can\'t even see it lol.' }
export interface State extends RunState { centerHits: number; area: Area; target: Circle; hitCount: number; misses: number }
export const initialState: State = { ...emptyRun, centerHits: 0, area: landscape, target: { x: 0.75, y: 0.5, radius: 1 / 40 }, hitCount: 0, misses: 0 }
export type Action = { type: 'difficulty'; difficulty: Difficulty } | { type: 'start'; now: number; area: Area; random?: () => number }
  | { type: 'input'; now: number; point: Point; random?: () => number } | { type: 'tick'; now: number } | { type: 'invalidate' } | { type: 'menu' }
export function currentScore(hitCount: number, misses: number, difficulty: Difficulty, version = SCORING_VERSION) {
  const mode = config[difficulty]
  const penalty = version === 1 && difficulty === 'hard' ? 4 : mode.penalty
  return runningScore(hitCount * mode.award, mode.cap, misses * penalty)
}
export function score(hitCount: number, misses: number, difficulty: Difficulty, version = SCORING_VERSION) { return Math.max(0, currentScore(hitCount, misses, difficulty, version)) }
export function transition(state: State, action: Action): State {
  if (action.type === 'menu') return { ...initialState, difficulty: state.difficulty }
  if (action.type === 'difficulty') return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
  if (action.type === 'invalidate') return ['active', 'ready'].includes(state.phase) ? { ...state, phase: 'invalid', reason: 'The play area changed size or orientation. Retry with a fresh target.' } : state
  if (action.type === 'start') return { ...initialState, difficulty: state.difficulty, phase: 'active', startedAt: action.now, area: action.area, target: spawn(config[state.difficulty].radius, action.area, action.random) }
  const next = finishTimed(state, action.now, DURATION)
  if (next.phase !== 'active' || action.type === 'tick' || !contains(action.point, next.area)) return next
  const hit = hits(action.point, next.target)
  // Every valid play-area click relocates the target, including a miss.
  return { ...next, hitCount: next.hitCount + Number(hit), centerHits: next.centerHits + Number(Math.hypot(action.point.x - next.target.x, action.point.y - next.target.y) <= next.target.radius / 4), misses: next.misses + Number(!hit), target: spawn(config[next.difficulty].radius, next.area, action.random) }
}

