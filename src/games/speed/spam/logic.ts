import type { Difficulty } from '../shared/grid.ts'
import { cappedScore, emptyRun, finishTimed, type RunState } from '../shared/run.ts'
import { metadata } from './metadata.ts'
import type { PressAction } from '../shared/usePressReleases.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const maxPoints = { normal: 50, hard: 60, pieman: 100 } as const
export const DURATION = 10_000
export interface State extends RunState { inputs: number; lock: string | null; zones: number[]; letters: string[]; red: number; letter: string }
export const initialState: State = { ...emptyRun, inputs: 0, lock: null, zones: [], letters: [], red: 0, letter: 'A' }
export type Action = PressAction | { type: 'difficulty'; difficulty: Difficulty } | { type: 'start'; random?: () => number } | { type: 'input'; now: number; token: string; pressToken?: string; key?: string; zone?: number; mobileKeyboard?: boolean; repeat?: boolean } | { type: 'tick'; now: number } | { type: 'menu' }
export function score(inputs: number, difficulty: Difficulty, version: number = SCORING_VERSION) { return cappedScore(inputs / ((version === 1 ? { normal: 4, hard: 3, pieman: 2 } : { normal: 4, hard: 2.5, pieman: 1.5 })[difficulty]), maxPoints[difficulty]) }
export function transition(state: State, action: Action): State {
  if (action.type === 'press-end' || action.type === 'press-reset') return state
  if (action.type === 'menu') return { ...initialState, difficulty: state.difficulty }
  if (action.type === 'difficulty') return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
  if (action.type === 'start') {
    const random = action.random ?? Math.random
    const zones = Array.from({ length: 10 }, () => Math.floor(random() * 4))
    const letters = Array.from({ length: 10 }, () => String.fromCharCode(65 + Math.floor(random() * 26)))
    return { ...initialState, difficulty: state.difficulty, phase: 'ready', zones, letters, red: zones[0], letter: letters[0] }
  }
  let next = state.phase === 'active' ? finishTimed(state, action.now, DURATION) : state
  if (next.phase === 'active') {
    const index = Math.min(9, Math.floor(next.elapsedMs / 1000))
    next = { ...next, red: next.zones[index], letter: next.letters[index] }
  }
  if (action.type === 'tick' || !['ready', 'active'].includes(next.phase)) return next
  if (action.repeat || (next.lock && next.lock !== action.token)) return next
  const keyboard = action.token.startsWith('key:')
  if (next.difficulty === 'hard' && (action.zone !== next.red || (keyboard && action.mobileKeyboard))) return next
  if (next.difficulty === 'pieman' && (!keyboard || action.key?.toUpperCase() !== next.letter)) return next
  return {
    ...next, phase: 'active', startedAt: next.phase === 'ready' ? action.now : next.startedAt, inputs: next.inputs + 1,
    lock: next.difficulty === 'pieman' ? null : next.lock ?? action.token
  }
}
export const descriptions = { normal: 'Input is locked after the first one. Click as fast as possible.', hard: 'What\'s input without control. Only inputs in the red will count.', pieman: 'No more drag clicking :) All inputs must match the letter.' }
