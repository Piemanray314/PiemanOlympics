import { metadata } from './metadata.ts'
import { contains, hits, landscape, type Area, type Circle, type Point } from '../shared/geometry.ts'
import { emptyRun, finishTimed, roundScore, type Difficulty, type RunState } from '../shared/run.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const DURATION = 30_000
export const ATTEMPTS = 20
export const EARLY_HIT_MS = 200
export const maxPoints = { normal: 60, hard: 100, pieman: 120 } as const
export const descriptions = { normal: 'Within 20 clicks, hit as many circles as possible! There is a time limit as well.', hard: 'These circles are too big.', pieman: 'That\'s a terrible viewing angle bro.' }
export interface Target { id: number; born: number; travelMs: number; radius: number; fromLeft: boolean; startY: number; endY: number }
export interface Hit { travelMs: number; radius: number }
export interface State extends RunState { centerHits: number; earlyHits: number; area: Area; targets: Target[]; nextSpawn: number; nextId: number; attempts: number; hitTargets: Hit[] }
export const initialState: State = { ...emptyRun, centerHits: 0, earlyHits: 0, area: landscape, targets: [], nextSpawn: 0, nextId: 0, attempts: 0, hitTargets: [] }
export type Action = { type: 'difficulty'; difficulty: Difficulty } | { type: 'start'; now: number; area: Area; random?: () => number }
  | { type: 'input'; now: number; point: Point; random?: () => number } | { type: 'tick'; now: number; random?: () => number } | { type: 'invalidate' } | { type: 'menu' }
export function targetPoints(target: Hit, difficulty: Difficulty, version = SCORING_VERSION) {
  const largestRadius = version === 1 ? 1 / 8 : 3 / 32
  const smallestRadius = largestRadius / 2
  const fastestTravel = version === 1 ? 500 : 700
  return 3 - (target.travelMs - fastestTravel) / 500 + (difficulty === 'normal' ? 0 : 2 * (largestRadius - target.radius) / smallestRadius) + (difficulty === 'pieman' ? 1 : 0)
}
export function score(targets: readonly Hit[], difficulty: Difficulty, version = SCORING_VERSION) {
  const cap = version === 1 ? { normal: 90, hard: 150, pieman: 180 }[difficulty] : maxPoints[difficulty]
  return roundScore(targets.reduce((sum, target) => sum + targetPoints(target, difficulty, version), 0), cap)
}
export function targetPosition(target: Target, elapsedMs: number, area: Area): Circle {
  const u = Math.max(0, Math.min(1, (elapsedMs - target.born) / target.travelMs))
  return { x: -target.radius + (area.width + 2 * target.radius) * (target.fromLeft ? u : 1 - u), y: target.startY + (target.endY - target.startY) * u, radius: target.radius }
}
function advance(state: State, now: number, random: () => number): State {
  const next = finishTimed(state, now, DURATION)
  if (next.phase !== 'active') return next
  let nextSpawn = next.nextSpawn
  let nextId = next.nextId
  const targets = [...next.targets]
  while (nextSpawn <= next.elapsedMs) {
    const radius = next.difficulty === 'normal' ? 3 / 32 : 3 / 64 + random() * (3 / 64)
    targets.push({ id: nextId++, born: nextSpawn, travelMs: 700 + random() * 1000, radius, fromLeft: random() < 0.5,
      startY: radius + random() * (next.area.height - 2 * radius), endY: radius + random() * (next.area.height - 2 * radius) })
    nextSpawn += 500
  }
  return { ...next, nextSpawn, nextId, targets: targets.filter(target => next.elapsedMs - target.born < target.travelMs) }
}
export function transition(state: State, action: Action): State {
  if (action.type === 'menu') return { ...initialState, difficulty: state.difficulty }
  if (action.type === 'difficulty') return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
  if (action.type === 'invalidate') return ['active', 'ready'].includes(state.phase) ? { ...state, phase: 'invalid', reason: 'The play area changed size or orientation. Retry with fresh targets.' } : state
  const random = action.random ?? Math.random
  if (action.type === 'start') return advance({ ...initialState, difficulty: state.difficulty, phase: 'active', startedAt: action.now, area: action.area }, action.now, random)
  const next = advance(state, action.now, random)
  if (next.phase !== 'active' || action.type === 'tick' || !contains(action.point, next.area)) return next
  // Spawn order gives older overlapping targets precedence, even under cover.
  const target = next.targets.find(target => hits(action.point, targetPosition(target, next.elapsedMs, next.area)))
  const attempts = next.attempts + 1
  return { ...next, attempts, centerHits: next.centerHits + Number(target !== undefined && Math.hypot(action.point.x - targetPosition(target, next.elapsedMs, next.area).x, action.point.y - targetPosition(target, next.elapsedMs, next.area).y) <= target.radius / 4), earlyHits: next.earlyHits + Number(target !== undefined && next.elapsedMs - target.born <= EARLY_HIT_MS), phase: attempts >= ATTEMPTS ? 'final' : 'active', targets: target ? next.targets.filter(item => item.id !== target.id) : next.targets,
    hitTargets: target ? [...next.hitTargets, { travelMs: target.travelMs, radius: target.radius }] : next.hitTargets }
}

