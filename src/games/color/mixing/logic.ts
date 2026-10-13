import { metadata } from './metadata.ts'
import { generatePuzzle, reconstructionError } from './mixing.ts'
import type { Puzzle } from './mixing.ts'
import { createControls, changeControl } from '../shared/controls.ts'
import type { Controls } from '../shared/controls.ts'
import { randomRgb } from '../shared/colors.ts'
import type { RGB } from '../shared/colors.ts'
import { roundPoints } from '../shared/run.ts'
import type { Difficulty, RunState } from '../shared/run.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const durationMs = 10000
export const points = { normal: 15, hard: 25, pieman: 35 }
export const descriptions = {
  normal: 'One color is missing. Figure out what makes the mixture!',
  hard: 'Why is there math in my art class.',
  pieman: 'Just guessing at this point tbh.',
}
export interface Attempt { puzzle: Puzzle; guesses: RGB[]; elapsedMs: number; reviewMs: number }
export interface State extends RunState {
  stage: 'guess' | 'review'; roundStartedAt: number; reviewStartedAt: number; puzzle: Puzzle | null; controls: Controls[]; attempts: Attempt[]
}
export function initialState(difficulty: Difficulty = 'normal'): State {
  return { phase: 'title', difficulty, startedAt: 0, elapsedMs: 0, stage: 'guess', roundStartedAt: 0, reviewStartedAt: 0, puzzle: null, controls: [], attempts: [] }
}
function newRound(state: State, now: number, random: () => number): State {
  return { ...state, stage: 'guess', roundStartedAt: now, puzzle: generatePuzzle(state.difficulty, random), controls: Array.from({ length: state.difficulty === 'pieman' ? 2 : 1 }, () => createControls(randomRgb(random))) }
}
export function roundScore(attempt: Attempt, mode: Difficulty) {
  const x = reconstructionError(attempt.puzzle, attempt.guesses, mode)
  const scale = mode === 'normal' ? 0.035 : mode === 'hard' ? 0.025 : 0.018
  return points[mode] * 2 ** (-((x / scale) ** (mode === 'pieman' ? 0.65 : 0.75)))
}
export const score = (attempts: readonly Attempt[], mode: Difficulty) => roundPoints(Math.min(points[mode] * 5, attempts.reduce((sum, a) => sum + roundScore(a, mode), 0)))
export type Action = { type: 'menu' } | { type: 'difficulty'; difficulty: Difficulty } | { type: 'start'; now: number } | { type: 'tick'; now: number }
  | { type: 'submit'; round: number; now: number } | { type: 'continue'; round: number; now: number } | { type: 'adjust'; picker: number; index: number; value: number; round: number; now: number }
export function transition(state: State, action: Action, random = Math.random): State {
  if (action.type === 'menu') return initialState(state.difficulty)
  if (action.type === 'difficulty') return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
  if (!Number.isFinite(action.now) || action.now < state.startedAt + state.elapsedMs) return state
  if (action.type === 'start') return state.phase === 'title' || state.phase === 'final' ? newRound({ ...initialState(state.difficulty), phase: 'active', startedAt: action.now }, action.now, random) : state
  if (state.phase !== 'active' || !state.puzzle) return state
  if (state.stage === 'review') {
    if (action.type !== 'continue' || action.round !== state.attempts.length - 1) return state
    const attempts = state.attempts.map((a, i) => i === state.attempts.length - 1 ? { ...a, reviewMs: action.now - state.reviewStartedAt } : a)
    const next = { ...state, elapsedMs: action.now - state.startedAt, attempts }
    return attempts.length === 5 ? { ...next, phase: 'final' } : newRound(next, action.now, random)
  }
  const expired = state.difficulty === 'pieman' && action.now >= state.roundStartedAt + durationMs
  if (action.type !== 'tick' && ('round' in action && action.round !== state.attempts.length)) return state
  if (expired || action.type === 'submit') {
    const elapsedMs = expired ? durationMs : action.now - state.roundStartedAt
    const attempt: Attempt = { puzzle: state.puzzle, guesses: state.controls.map(c => c.rgb), elapsedMs, reviewMs: 0 }
    return { ...state, stage: 'review', elapsedMs: action.now - state.startedAt, reviewStartedAt: state.roundStartedAt + elapsedMs, attempts: [...state.attempts, attempt] }
  }
  if (action.type === 'continue') return state
  const next = { ...state, elapsedMs: action.now - state.startedAt }
  if (action.type === 'tick') return next
  if (!Number.isInteger(action.picker) || action.picker < 0 || action.picker >= state.controls.length) return state
  return { ...next, controls: state.controls.map((c, i) => i === action.picker ? changeControl(c, action.index, action.value) : c) }
}
