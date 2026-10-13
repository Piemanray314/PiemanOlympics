import { metadata } from './metadata.ts'
import { grayFor, randomRgb, uniformLightnessRgb } from '../shared/colors.ts'
import type { RGB } from '../shared/colors.ts'
import { changeControl, createControls } from '../shared/controls.ts'
import type { Controls } from '../shared/controls.ts'
import { roundPoints } from '../shared/run.ts'
import type { Difficulty, RunState } from '../shared/run.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const points = { normal: 15, hard: 25, pieman: 32 }
export const limits = { normal: 80, hard: 50, pieman: 30 }
export const descriptions = {
  normal: 'Use the slider to guess the lightness of each color.',
  hard: 'Random RGB is too easy. Let\'s make that lightness uniformly random and less forgiving :)',
  pieman: 'Converse, baby! Back to RGB though :(',
}
export interface Challenge { reference: RGB; lockedChannel: number | null }
export function generateChallenge(mode: Difficulty, random = Math.random): Challenge {
  if (mode !== 'pieman') return { reference: mode === 'normal' ? randomRgb(random) : uniformLightnessRgb(random), lockedChannel: null }
  for (let i = 0; i < 256; i++) {
    const reference = randomRgb(random)
    const lockedChannel = Math.floor(random() * 3)
    if (Math.abs(reference[lockedChannel] - grayFor(reference)) >= 30) return { reference, lockedChannel }
  }
  // Bound retries so even a degenerate test RNG cannot hang the game.
  return { reference: [255, 0, 0], lockedChannel: 0 }
}
export interface Attempt extends Challenge { guess: number | RGB; elapsedMs: number; reviewMs?: number }
export interface State extends RunState, Challenge { stage: 'guess' | 'review'; roundStartedAt: number; gray: number; controls: Controls; attempts: Attempt[] }
export function initialState(difficulty: Difficulty = 'normal'): State {
  return { phase: 'title', difficulty, startedAt: 0, elapsedMs: 0, stage: 'guess', roundStartedAt: 0, reference: [0, 0, 0], lockedChannel: null,
    gray: 255, controls: createControls([255, 255, 255], 'rgb'), attempts: [] }
}
function newRound(state: State, now: number, random: () => number): State {
  const challenge = generateChallenge(state.difficulty, random)
  const initial = [...randomRgb(random)] as [number, number, number]
  if (challenge.lockedChannel !== null) initial[challenge.lockedChannel] = challenge.reference[challenge.lockedChannel]
  return { ...state, ...challenge, stage: 'guess', roundStartedAt: now, gray: 255, controls: createControls(initial, 'rgb') }
}
export function distance(attempt: Attempt) {
  return Math.abs((typeof attempt.guess === 'number' ? attempt.guess : grayFor(attempt.guess)) - grayFor(attempt.reference))
}
export function roundScore(attempt: Attempt, mode: Difficulty) {
  const d = distance(attempt)
  return d >= limits[mode] ? 0 : points[mode] * (1 - d / limits[mode]) ** 2
}
export function score(attempts: readonly Attempt[], mode: Difficulty) {
  return roundPoints(Math.min(points[mode] * 5, attempts.reduce((sum, a) => sum + roundScore(a, mode), 0)))
}
export type Action = { type: 'menu' } | { type: 'difficulty'; difficulty: Difficulty } | { type: 'start'; now: number } | { type: 'tick'; now: number }
  | { type: 'continue'; round: number; now: number } | { type: 'submit'; round: number; now: number } | { type: 'gray'; value: number; round: number; now: number }
  | { type: 'adjust'; index: number; value: number; round: number; now: number }
export function transition(state: State, action: Action, random = Math.random): State {
  if (action.type === 'menu') return initialState(state.difficulty)
  if (action.type === 'difficulty') return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
  if (!Number.isFinite(action.now) || action.now < state.startedAt + state.elapsedMs) return state
  if (action.type === 'start') return state.phase === 'title' || state.phase === 'final'
    ? newRound({ ...initialState(state.difficulty), phase: 'active', startedAt: action.now }, action.now, random) : state
  if (state.phase !== 'active') return state
  if (state.stage === 'review') {
    if (action.type !== 'continue' || action.round !== state.attempts.length - 1) return state
    const attempts = state.attempts.map((a, i) => i === state.attempts.length - 1 ? { ...a, reviewMs: action.now - state.roundStartedAt } : a)
    const next = { ...state, elapsedMs: action.now - state.startedAt, attempts }
    return attempts.length === 5 ? { ...next, phase: 'final' } : newRound(next, action.now, random)
  }
  if (action.type === 'continue') return state
  const elapsedMs = action.now - state.startedAt
  if (action.type === 'tick') return { ...state, elapsedMs }
  if (action.round !== state.attempts.length) return state
  if (action.type === 'gray') return state.difficulty !== 'pieman' && Number.isFinite(action.value) && action.value >= 0 && action.value <= 255 ? { ...state, elapsedMs, gray: action.value } : state
  if (action.type === 'adjust') return state.difficulty === 'pieman' && action.index !== state.lockedChannel
    ? { ...state, elapsedMs, controls: changeControl(state.controls, action.index, action.value) } : state
  const attempt: Attempt = { reference: state.reference, lockedChannel: state.lockedChannel,
    guess: state.difficulty === 'pieman' ? state.controls.rgb : state.gray, elapsedMs: action.now - state.roundStartedAt }
  const attempts = [...state.attempts, attempt]
  return { ...state, stage: 'review', roundStartedAt: action.now, elapsedMs, attempts }
}
