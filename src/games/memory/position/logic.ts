import { metadata } from './metadata.ts'
import { roundPoints } from '../shared/run.ts'
import type { Difficulty, RunState } from '../shared/run.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const descriptions = {
  normal: '3 dots will appear on the screen. Memorize their positions, then click Recall. Click where you believe the dots were.',
  hard: '5 dots.',
  pieman: "You're taking too long zzz",
}
export const counts = { normal: 3, hard: 5, pieman: 7 }
export const maxPoints = { normal: 50, hard: 100, pieman: 150 }
export interface Point { x: number; y: number }
export interface Area { width: number; height: number }
export const radius = (area: Area) => Math.min(area.width, area.height) / 100
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export const lineOpacity = (d: number) => Math.max(0, Math.min(1, (50 - d) / 45))
export function score(d: number, difficulty: Difficulty, version = SCORING_VERSION) {
  const limit = version === 1 || difficulty === 'normal' ? 75 : difficulty === 'hard' ? 80 : 100
  return d >= limit ? 0 : roundPoints(maxPoints[difficulty] * (1 - d / limit) ** 2)
}
export function spawn(count: number, area: Area, random = Math.random): Point[] {
  const r = radius(area)
  const points: Point[] = []
  for (let i = 0; i < count; i++) {
    let accepted = false
    for (let attempt = 0; attempt < 1000; attempt++) {
      const point = { x: r + random() * (area.width - 2 * r), y: r + random() * (area.height - 2 * r) }
      if (points.every(other => distance(point, other) >= 20 * r)) { points.push(point); accepted = true; break }
    }
    if (!accepted) {
      for (let y = r; y <= area.height - r && !accepted; y += 21 * r) {
        for (let x = r; x <= area.width - r; x += 21 * r) {
          const point = { x, y }
          if (points.every(other => distance(point, other) >= 20 * r)) { points.push(point); accepted = true; break }
        }
      }
    }
    if (!accepted) throw new Error('Play area cannot fit the dots')
  }
  return points
}
export function match(guesses: readonly Point[], targets: readonly Point[], area: Area): { target: number; d: number }[] {
  let best = Infinity
  let result: { target: number; d: number }[] = []
  const visit = (i: number, used: number, total: number, pairs: { target: number; d: number }[]) => {
    if (result.length && total >= best) return
    if (i === guesses.length) { best = total; result = pairs; return }
    targets.forEach((point, target) => {
      if (used & (1 << target)) return
      const d = distance(guesses[i], point) / radius(area)
      visit(i + 1, used | (1 << target), total + d, [...pairs, { target, d }])
    })
  }
  visit(0, 0, 0, [])
  return result
}
export interface State extends RunState { stage: 'memorize' | 'recall' | 'reveal'; area: Area; targets: Point[]; guesses: Point[] }
export const initialState: State = { phase: 'title', difficulty: 'normal', startedAt: 0, elapsedMs: 0, stage: 'memorize', area: { width: 1, height: 1 }, targets: [], guesses: [] }
export type Action = { type: 'menu' } | { type: 'difficulty'; difficulty: Difficulty } | { type: 'start'; now: number; area: Area; random?: () => number }
  | { type: 'tick' | 'recall' | 'continue'; now: number } | { type: 'input'; now: number; point: Point }
export function transition(state: State, action: Action): State {
  if (action.type === 'menu') return { ...initialState, difficulty: state.difficulty }
  if (action.type === 'difficulty') return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
  if (action.type === 'start') return state.phase !== 'active' ? { ...initialState, phase: 'active', difficulty: state.difficulty, startedAt: action.now, area: action.area, targets: spawn(counts[state.difficulty], action.area, action.random) } : state
  if (state.phase !== 'active' || action.now < state.startedAt + state.elapsedMs) return state
  const next: State = { ...state, elapsedMs: action.now - state.startedAt }
  if (action.type === 'recall' && next.stage === 'memorize') return { ...next, stage: 'recall' }
  if (action.type === 'continue' && next.stage === 'reveal') return { ...next, phase: 'final' }
  if (action.type !== 'input' || next.stage !== 'recall') return next
  const p = action.point
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || p.x < 0 || p.x > state.area.width || p.y < 0 || p.y > state.area.height) return next
  const guesses = [...next.guesses, p]
  return { ...next, guesses, stage: guesses.length === next.targets.length ? 'reveal' : 'recall' }
}
