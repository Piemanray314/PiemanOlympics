import { metadata } from './metadata.ts'
import { randomRgb } from '../shared/colors.ts'
import type { RGB } from '../shared/colors.ts'
import { roundPoints, shuffled } from '../shared/run.ts'
import type { Difficulty, RunState } from '../shared/run.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const durationMs = 30000
export const points = { normal: 1, hard: 2, pieman: 4 }
export const softcaps = { normal: 50, hard: 80, pieman: 100 }
export const sizes = { normal: 4, hard: 6, pieman: 8 }
export const descriptions = {
  normal: 'Spot the odd color out and click it. Colors get harder as you progress.',
  hard: 'Bigger grid! Smaller difference!',
  pieman: 'Hey, there\'s more now!',
}
export function difference(mode: Difficulty, cleared: number, version = SCORING_VERSION) {
  const offset = version === 1 ? 0 : 10
  const first = 30 + offset
  const second = 50 + offset
  const hard = 20 + offset
  return Math.max(1, mode === 'normal' ? cleared <= first ? 50 + offset - cleared : cleared <= second ? 20 - Math.floor((cleared - first) / 2) : 10 - Math.floor((cleared - second) / 5)
    : mode === 'hard' ? cleared <= hard ? 30 + offset - cleared : 10 - Math.floor((cleared - hard) / 2) : 20 - cleared)
}
export function partition(D: number, random = Math.random): RGB {
  if (!Number.isInteger(D) || D < 1 || D > 60) throw new Error('Invalid RGB difference')
  if (D < 3) return shuffled(D === 1 ? [1, 0, 0] : [1, 1, 0], random) as unknown as RGB
  const first = 1 + Math.floor(random() * (D - 1))
  let second = 1 + Math.floor(random() * (D - 2))
  if (second >= first) second++
  const low = Math.min(first, second)
  const high = Math.max(first, second)
  return shuffled([low, high - low, D - high], random) as unknown as RGB
}
export function imposterColor(base: RGB, D: number, random = Math.random): RGB {
  return partition(D, random).map((delta, i) => {
    const positive = base[i] + delta <= 255
    const negative = base[i] - delta >= 0
    const sign = positive && negative ? random() < 0.5 ? -1 : 1 : positive ? 1 : -1
    return base[i] + sign * delta
  }) as unknown as RGB
}
export interface Board { number: number; base: RGB; targets: { cell: number; rgb: RGB }[] }
export function generateBoard(mode: Difficulty, cleared: number, number: number, random = Math.random): Board {
  const base = randomRgb(random)
  const count = mode === 'pieman' ? 1 + Math.floor(random() * 4) : 1
  const cells = shuffled(Array.from({ length: sizes[mode] ** 2 }, (_, i) => i), random).slice(0, count)
  return { number, base, targets: cells.map(cell => ({ cell, rgb: imposterColor(base, difference(mode, cleared), random) })) }
}
export function score(cleared: number, mode: Difficulty, identified = cleared, version = SCORING_VERSION) {
  const earned = mode === 'pieman' && version >= 2 ? identified + cleared * 3 : cleared * points[mode]
  return roundPoints(Math.min(earned, softcaps[mode]) + Math.max(0, earned - softcaps[mode]) / 10)
}
export interface State extends RunState {
  cleared: number; identified: number; wrong: number; board: Board | null; selected: number[]; wrongCell: number | null; frozenUntil: number | null
}
export function initialState(difficulty: Difficulty = 'normal'): State {
  return { phase: 'title', difficulty, startedAt: 0, elapsedMs: 0, cleared: 0, identified: 0, wrong: 0, board: null, selected: [], wrongCell: null, frozenUntil: null }
}
export type Action = { type: 'menu' } | { type: 'difficulty'; difficulty: Difficulty } | { type: 'start'; now: number } | { type: 'tick'; now: number }
  | { type: 'input'; cell: number; point?: readonly [number, number]; board: number; now: number }
export function transition(state: State, action: Action, random = Math.random): State {
  if (action.type === 'menu') return initialState(state.difficulty)
  if (action.type === 'difficulty') return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
  if (!Number.isFinite(action.now) || action.now < state.startedAt + state.elapsedMs) return state
  if (action.type === 'start') return state.phase === 'title' || state.phase === 'final'
    ? { ...initialState(state.difficulty), phase: 'active', startedAt: action.now, board: generateBoard(state.difficulty, 0, 1, random) } : state
  if (state.phase !== 'active' || !state.board) return state
  const elapsedMs = Math.min(durationMs, action.now - state.startedAt)
  if (elapsedMs >= durationMs) return { ...state, phase: 'final', elapsedMs }
  if (state.frozenUntil !== null) {
    if (action.now >= state.frozenUntil) return { ...state, elapsedMs, frozenUntil: null, wrongCell: null, selected: [], board: generateBoard(state.difficulty, state.cleared, state.board.number + 1, random) }
    return action.type === 'tick' ? { ...state, elapsedMs } : state
  }
  if (action.type === 'tick') return { ...state, elapsedMs }
  if (action.board !== state.board.number || !Number.isInteger(action.cell) || action.cell < 0 || action.cell >= sizes[state.difficulty] ** 2 || state.selected.includes(action.cell)) return state
  if (!state.board.targets.some(t => t.cell === action.cell)) return { ...state, elapsedMs, wrong: state.wrong + 1, wrongCell: action.cell, frozenUntil: action.now + 1000 }
  const selected = [...state.selected, action.cell]
  if (selected.length < state.board.targets.length) return { ...state, elapsedMs, identified: state.identified + 1, selected }
  const cleared = state.cleared + 1
  return { ...state, elapsedMs, cleared, identified: state.identified + 1, selected: [], board: generateBoard(state.difficulty, cleared, state.board.number + 1, random) }
}
