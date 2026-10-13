import { metadata } from './metadata.ts'
import { oklabDistance, oklabToRgb, randomRgb, rgbToOklab, clamp } from '../shared/colors.ts'
import type { RGB } from '../shared/colors.ts'
import { changeControl, controlValues, createControls } from '../shared/controls.ts'
import type { ColorMode, Controls } from '../shared/controls.ts'
import { roundPoints } from '../shared/run.ts'
import type { Difficulty, RunState } from '../shared/run.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const points = { normal: 15, hard: 25, pieman: 35 }
export const descriptions = {
  normal: 'Replicate the first shown color by using the sliders and submitting.',
  hard: 'Memorize both colors before they fade.',
  pieman: 'Have confidence! You can do it !!',
}
export const exposureMs = (mode: Difficulty) => mode === 'normal' ? 3000 : 4000
export interface Edit { index: number; mode: ColorMode; value: number }
export interface Attempt { references: RGB[]; asked: number; initial: RGB; guess: RGB; edits: Edit[]; elapsedMs: number; reviewMs?: number }
export interface State extends RunState {
  stage: 'show' | 'fade' | 'guess' | 'review'; roundStartedAt: number; references: RGB[]; asked: number; initial: RGB; controls: Controls
  locks: boolean[]; edit: { index: number; changed: boolean } | null; edits: Edit[]; attempts: Attempt[]
}
export function initialState(difficulty: Difficulty = 'normal'): State {
  return { phase: 'title', difficulty, startedAt: 0, elapsedMs: 0, stage: 'show', roundStartedAt: 0, references: [], asked: 0,
    initial: [0, 0, 0], controls: createControls([0, 0, 0]), locks: [false, false, false], edit: null, edits: [], attempts: [] }
}
function newRound(state: State, now: number, random: () => number): State {
  const references = Array.from({ length: state.difficulty === 'normal' ? 1 : 2 }, () => randomRgb(random))
  const asked = state.difficulty === 'normal' ? 0 : Math.floor(random() * 2)
  const initial = [...randomRgb(random)] as [number, number, number]
  if (initial.every((c, i) => c === references[asked][i])) initial[0] = (initial[0] + 1) % 256
  return { ...state, stage: 'show', roundStartedAt: now, references, asked, initial, controls: createControls(initial), locks: [false, false, false], edit: null, edits: [] }
}
export function roundScore(reference: RGB, guess: RGB, mode: Difficulty) {
  return points[mode] * 2 ** (-300 * oklabDistance(reference, guess) ** 2)
}
export function score(attempts: readonly Attempt[], mode: Difficulty) {
  return roundPoints(Math.min(points[mode] * 5, attempts.reduce((sum, a) => sum + roundScore(a.references[a.asked], a.guess, mode), 0)))
}
export function fadingColor(reference: RGB, progress: number): RGB {
  const lab = rgbToOklab(reference)
  const destination = lab[0] >= 0.5 ? 0 : 1
  const t = clamp(progress)
  return oklabToRgb([lab[0] * (1 - t) + destination * t, lab[1] * (1 - t), lab[2] * (1 - t)]).map(c => clamp(c, 0, 255)) as unknown as RGB
}
export type Action = { type: 'menu' } | { type: 'difficulty'; difficulty: Difficulty } | { type: 'start'; now: number } | { type: 'tick'; now: number }
  | { type: 'continue'; round: number; now: number } | { type: 'submit'; round: number; now: number } | { type: 'toggle'; round: number; now: number }
  | { type: 'begin'; index: number; round: number; now: number } | { type: 'commit'; index: number; round: number; now: number }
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
  const inRound = action.now - state.roundStartedAt
  const stage = inRound >= exposureMs(state.difficulty) ? 'guess' : inRound >= 3000 ? 'fade' : 'show'
  const current = { ...state, elapsedMs, stage } as State
  if (action.type === 'tick') return current
  if (action.round !== state.attempts.length || stage !== 'guess') return state
  if (action.type === 'toggle') return state.edit ? state : { ...current, controls: { ...state.controls, mode: state.controls.mode === 'hsv' ? 'rgb' : 'hsv' } }
  if (action.type === 'submit') {
    if (state.edit) return state
    const attempt: Attempt = { references: state.references, asked: state.asked, initial: state.initial, guess: state.controls.rgb, edits: state.edits, elapsedMs: inRound }
    const attempts = [...state.attempts, attempt]
    return { ...current, stage: 'review', roundStartedAt: action.now, attempts }
  }
  if (!Number.isInteger(action.index) || action.index < 0 || action.index > 2 || state.locks[action.index]) return state
  if (action.type === 'begin') return state.edit ? state : { ...current, edit: { index: action.index, changed: false } }
  const edit = state.edit
  if (!edit || edit.index !== action.index) return state
  if (action.type === 'adjust') {
    const controls = changeControl(state.controls, action.index, action.value)
    return { ...current, controls, edit: { ...edit, changed: edit.changed || controlValues(controls)[action.index] !== controlValues(state.controls)[action.index] } }
  }
  const value = controlValues(state.controls)[action.index]
  const changed = edit.changed
  return { ...current, edit: null,
    locks: state.locks.map((locked, i) => locked || (state.difficulty === 'pieman' && changed && i === action.index)),
    edits: state.difficulty === 'pieman' && changed ? [...state.edits, { index: action.index, mode: state.controls.mode, value }] : state.edits }
}
