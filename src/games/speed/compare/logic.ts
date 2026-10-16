import { shuffle, type Difficulty } from '../shared/grid.ts'
import { runningScore, emptyRun, finishTimed, type RunState } from '../shared/run.ts'
import { metadata } from './metadata.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const maxPoints = { normal: 50, hard: 75, pieman: 100 } as const
export const DURATION = 15_000
export interface State extends RunState { numbers: number[]; correct: number; wrong: number }
export const initialState: State = { ...emptyRun, numbers: [], correct: 0, wrong: 0 }
export type Action = { type: 'difficulty'; difficulty: Difficulty } | { type: 'start'; now: number; random?: () => number } | { type: 'input'; point?: [number, number]; zone: number; now: number; random?: () => number } | { type: 'tick'; now: number } | { type: 'menu' }
export function createNumbers(difficulty: Difficulty, random: () => number = Math.random) {
  const low = difficulty === 'pieman' ? -99 : 0
  const high = difficulty === 'normal' ? 9 : difficulty === 'hard' ? 19 : 99
  return shuffle(Array.from({ length: high - low + 1 }, (_, i) => low + i), random).slice(0, difficulty === 'normal' ? 2 : 4)
}
export function currentScore(correct: number, wrong: number, difficulty: Difficulty, version: number = SCORING_VERSION) {
  const raw = version === 1 ? correct / ({ normal: 2, hard: 1.4, pieman: 1 }[difficulty]) : correct * ({ normal: 1, hard: 1.5, pieman: 2 }[difficulty])
  return runningScore(raw, maxPoints[difficulty], wrong)
}
export function score(correct: number, wrong: number, difficulty: Difficulty, version: number = SCORING_VERSION) { return Math.max(0, currentScore(correct, wrong, difficulty, version)) }
export function transition(state: State, action: Action): State {
  if (action.type === 'menu') return { ...initialState, difficulty: state.difficulty }
  if (action.type === 'difficulty') return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
  if (action.type === 'start') return { ...initialState, difficulty: state.difficulty, phase: 'active', startedAt: action.now, numbers: createNumbers(state.difficulty, action.random) }
  const next = finishTimed(state, action.now, DURATION)
  if (next.phase !== 'active' || action.type === 'tick') return next
  if (!Number.isInteger(action.zone) || action.zone < 0 || action.zone >= state.numbers.length) return next
  const correct = state.numbers[action.zone] === Math.max(...state.numbers)
  return { ...next, correct: state.correct + Number(correct), wrong: state.wrong + Number(!correct), numbers: createNumbers(state.difficulty, action.random) }
}
export const descriptions = { normal: 'Identity and click the larger number as fast as possible.', hard: 'Four numbers now and a slightly larger range.', pieman: 'This would be child\'s play if it were only positive numbers.' }
