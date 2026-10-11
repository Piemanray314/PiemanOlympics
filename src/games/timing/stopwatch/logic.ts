import { metadata } from './metadata.ts'
import { emptyState, randomBetween, tenth, type Difficulty, type TimingState } from '../shared/common.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const ROUND_COUNT = 5
export const descriptions = {
  normal: 'Hit the stopwatch as close to 5 seconds as possible.',
  hard: 'I need 8 seconds, but the display broke.',
  pieman: 'My stopwatch is a little broken. But I need 10 seconds.',
}
export const targets = { normal: 5000, hard: 8000, pieman: 10000 }
export const maxPoints = { normal: 50, hard: 100, pieman: 150 }
export interface Attempt { stoppedMs: number; speed: number; errorMs: number }
export interface State extends TimingState { startedAt: number; elapsedMs: number; speed: number; attempts: Attempt[] }
export const initialState: State = { ...emptyState, startedAt: 0, elapsedMs: 0, speed: 1, attempts: [] }
export type Action = { type: 'difficulty'; difficulty: Difficulty } | { type: 'start' | 'continue' | 'retry'; now: number; random?: () => number }
  | { type: 'input' | 'tick'; now: number } | { type: 'interrupt' | 'menu' }

export function award(error: number, difficulty: Difficulty, speed = 1) {
  const window = 500 * (difficulty === 'pieman' ? speed : 1)
  const fraction = Math.max(0, 1 - Math.abs(error) / window)
  return maxPoints[difficulty] / ROUND_COUNT * fraction ** (difficulty === 'normal' ? 4 : 2)
}
export function score(attempts: readonly Attempt[], difficulty: Difficulty) { return tenth(attempts.reduce((sum, attempt) => sum + award(attempt.errorMs, difficulty, attempt.speed), 0)) }
export function opacity(elapsedMs: number, difficulty: Difficulty) {
  return difficulty === 'normal' ? 1 : Math.max(0, Math.min(1, 1 - (elapsedMs - 1000) / (difficulty === 'hard' ? 2000 : 1000)))
}
export function displayTime(elapsedMs: number, speed: number) {
  return (elapsedMs * speed / 1000).toFixed(3)
}
export function transition(state: State, action: Action): State {
  if (action.type === 'menu') return { ...initialState, difficulty: state.difficulty }
  if (action.type === 'difficulty') return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
  if (['start', 'continue', 'retry'].includes(action.type)) {
    if (action.type !== 'start' && action.type !== 'continue' && action.type !== 'retry') return state
    if (action.type === 'start' ? !['title', 'final'].includes(state.phase) : action.type === 'continue' ? state.phase !== 'round-result' : state.phase !== 'interrupted') return state
    return { ...state, phase: 'active', startedAt: action.now, elapsedMs: 0,
      attempts: action.type === 'start' ? [] : state.attempts, speed: state.difficulty === 'pieman' ? randomBetween(1, 2, action.random) : 1 }
  }
  if (action.type === 'interrupt') return state.phase === 'active' ? { ...state, phase: 'interrupted', elapsedMs: 0 } : state
  if (state.phase !== 'active' || (action.type !== 'input' && action.type !== 'tick')) return state
  const elapsedMs = Math.max(state.elapsedMs, action.now - state.startedAt)
  if (action.type === 'tick') return { ...state, elapsedMs }
  const stoppedMs = elapsedMs * state.speed
  const attempts = [...state.attempts, { stoppedMs, speed: state.speed, errorMs: stoppedMs - targets[state.difficulty] }]
  return { ...state, elapsedMs, attempts, phase: attempts.length === ROUND_COUNT ? 'final' : 'round-result' }
}
