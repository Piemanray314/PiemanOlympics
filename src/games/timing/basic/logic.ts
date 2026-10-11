import { metadata } from './metadata.ts'
import { emptyState, meanAbsolute, randomBetween, tenth, type Difficulty, type TimingState } from '../shared/common.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export function noteCount(difficulty: Difficulty, version = SCORING_VERSION) { return version === 1 || difficulty !== 'pieman' ? 10 : 15 }
export const TRAVEL_MS = 2000
export const MARKER_POSITION = 0.2
export const ALIGN_MS = TRAVEL_MS * (1 - MARKER_POSITION)
export function hitWindow(difficulty: Difficulty, version = SCORING_VERSION) { return version === 1 ? 200 : { normal: 200, hard: 150, pieman: 100 }[difficulty] }
export const descriptions = {
  normal: 'Tap when the dot aligns with the marker.',
  hard: 'Oops I shifted some notes.',
  pieman: "It's just a mess now huh.",
}
export const maxPoints = { normal: 100, hard: 120, pieman: 150 }
export interface State extends TimingState {
  startedAt: number
  elapsedMs: number
  spawns: number[]
  hits: (number | null)[]
  judged: boolean[]
  lastError: number | null
}
export const initialState: State = { ...emptyState, startedAt: 0, elapsedMs: 0, spawns: [], hits: [], judged: [], lastError: null }
export type Action = { type: 'difficulty'; difficulty: Difficulty } | { type: 'start' | 'retry'; now: number; random?: () => number }
  | { type: 'tick' | 'input'; now: number } | { type: 'interrupt' | 'menu' }

export function schedule(difficulty: Difficulty, random = Math.random, version = SCORING_VERSION) {
  const spawns = [0]
  for (let i = 1; i < noteCount(difficulty, version); i++) spawns.push(spawns[i - 1] + (difficulty === 'normal' ? 750 : difficulty === 'hard' ? (random() < 0.5 ? 500 : 1000) : randomBetween(version === 1 ? 500 : 200, 1000, random)))
  return spawns
}
export function noteAward(error: number, difficulty: Difficulty, version = SCORING_VERSION) {
  const x = Math.abs(error)
  const window = hitWindow(difficulty, version)
  return x > window ? 0 : maxPoints[difficulty] / noteCount(difficulty, version) * ((window - x) / window) ** 2
}
export function score(hits: readonly (number | null)[], difficulty: Difficulty, version = SCORING_VERSION) {
  return tenth(hits.reduce<number>((sum, error) => sum + (error === null ? 0 : noteAward(error, difficulty, version)), 0))
}
export function averageError(hits: readonly (number | null)[]) { return meanAbsolute(hits.filter((error): error is number => error !== null)) }
export function duration(spawns: readonly number[], difficulty: Difficulty = 'normal') { return (spawns.at(-1) ?? 0) + ALIGN_MS + hitWindow(difficulty) }
export function notePosition(spawn: number, elapsedMs: number) { return 1 - (elapsedMs - spawn) / TRAVEL_MS }

export function transition(state: State, action: Action): State {
  if (action.type === 'menu') return { ...initialState, difficulty: state.difficulty }
  if (action.type === 'difficulty') return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
  if (action.type === 'start' || action.type === 'retry') {
    if (!(action.type === 'retry' ? state.phase === 'interrupted' : ['title', 'final'].includes(state.phase))) return state
    return { ...initialState, difficulty: state.difficulty, phase: 'active', startedAt: action.now,
      spawns: schedule(state.difficulty, action.random), hits: Array(noteCount(state.difficulty)).fill(null), judged: Array(noteCount(state.difficulty)).fill(false) }
  }
  if (action.type === 'interrupt') return state.phase === 'active' ? { ...state, phase: 'interrupted' } : state
  if (state.phase !== 'active' || (action.type !== 'input' && action.type !== 'tick')) return state
  const elapsedMs = Math.max(state.elapsedMs, action.now - state.startedAt)
  const window = hitWindow(state.difficulty)
  const judged = state.judged.map((done, i) => done || elapsedMs > state.spawns[i] + ALIGN_MS + window)
  if (elapsedMs > duration(state.spawns, state.difficulty)) return { ...state, phase: 'final', elapsedMs: duration(state.spawns, state.difficulty), judged: Array(noteCount(state.difficulty)).fill(true) }
  const next = { ...state, elapsedMs, judged }
  if (action.type !== 'input') return next
  const index = state.spawns.findIndex((spawn, i) => !judged[i] && Math.abs(elapsedMs - spawn - ALIGN_MS) <= window)
  if (index < 0) return next
  const lastError = elapsedMs - state.spawns[index] - ALIGN_MS
  const hits = [...state.hits]
  hits[index] = lastError
  judged[index] = true
  return { ...next, hits, lastError }
}
