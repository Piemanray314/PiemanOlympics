import type { Difficulty } from '../shared/grid.ts'
import { runningScore, emptyRun, finishTimed, type RunState } from '../shared/run.ts'
import { metadata } from './metadata.ts'
import type { PressAction } from '../shared/usePressReleases.ts'

export const SCORING_VERSION: number = metadata.scoringVersion


export const maxPoints = { normal: 50, hard: 75, pieman: 100 } as const
export const DURATION = 10_000
export interface State extends RunState { red: number; progress: number; correct: number; wrong: number }
export const initialState: State = { ...emptyRun, red: 0, progress: 0, correct: 0, wrong: 0 }
export type Action = PressAction | { type: 'difficulty'; difficulty: Difficulty } | { type: 'start'; now: number } | { type: 'input'; point?: [number, number]; pressToken?: string; zone: number; now: number } | { type: 'tick'; now: number } | { type: 'menu' }
export function currentScore(correct: number, wrong: number, difficulty: Difficulty) {
  return runningScore(correct / ({ normal: 2, hard: 1.7, pieman: 1.4 }[difficulty]), maxPoints[difficulty], wrong * 0.5)
}
export function score(correct: number, wrong: number, difficulty: Difficulty) { return Math.max(0, currentScore(correct, wrong, difficulty)) }
export function transition(state: State, action: Action): State {
  if (action.type === 'press-end' || action.type === 'press-reset') return state
  if (action.type === 'menu') return { ...initialState, difficulty: state.difficulty }
  if (action.type === 'difficulty') return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
  if (action.type === 'start') return { ...initialState, difficulty: state.difficulty, phase: 'ready' }
  let next = finishTimed(state, action.now, DURATION)
  if (next.phase === 'ready' && action.type === 'input' && Number.isInteger(action.zone) && action.zone >= 0 && action.zone < (state.difficulty === 'normal' ? 2 : 4)) {
    next = { ...next, phase: 'active', startedAt: action.now }
  }
  if (next.phase !== 'active' || action.type === 'tick') return next
  if (!Number.isInteger(action.zone) || action.zone < 0 || action.zone >= (state.difficulty === 'normal' ? 2 : 4)) return next
  if (action.zone !== state.red) return { ...next, wrong: state.wrong + 1 }
  const progress = state.progress + 1
  const move = progress === (state.difficulty === 'pieman' ? 2 : 1)
  const red = move ? state.difficulty === 'normal' ? 1 - state.red : [2, 0, 3, 1][state.red] : state.red
  return { ...next, correct: state.correct + 1, progress: move ? 0 : progress, red }
}
export const descriptions = { normal: 'Click the red as it alternates between left and right as fast as possible.', hard: 'The motion turns from horizontals to spins.', pieman: 'Now you have to double click :)' }
