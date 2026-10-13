import { metadata } from './metadata.ts'
import { shuffled, roundPoints } from '../shared/run.ts'
import type { Difficulty, RunState } from '../shared/run.ts'
import { standardColors } from '../../shared/colors.ts'
import type { PrimaryColor } from '../../shared/colors.ts'
import { gameSymbols } from '../../shared/symbols.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const descriptions = {
  normal: 'Memorize all the squares, then press Recall. Recall every. single. square.',
  hard: 'Nobody said it will be easy.',
  pieman: "POV: You're larping Ayanokouji.",
}
export const legacyConfig = { normal: { rows: 3, columns: 3, cap: 50, base: 1.25, offset: 3 }, hard: { rows: 3, columns: 5, cap: 100, base: 1.15, offset: 8 }, pieman: { rows: 5, columns: 5, cap: 160, base: 1.1, offset: 15 } }
export const config = { normal: { rows: 3, columns: 3, cap: 75, base: 1.1, offset: 5 }, hard: { rows: 3, columns: 5, cap: 125, base: 1.04, offset: 15 }, pieman: { rows: 5, columns: 5, cap: 200, base: 1.01, offset: 30 } }
export interface Tile { color: PrimaryColor; symbol: string }
export const penaltySeconds = (mistakes: number, version = SCORING_VERSION) => version < 3 ? mistakes * 3 : mistakes * (mistakes + 1) / 2
export function score(elapsedMs: number, mistakes: number, difficulty: Difficulty, version = SCORING_VERSION) {
  const c = (version === 1 ? legacyConfig : config)[difficulty]
  return roundPoints(Math.min(c.cap, c.cap * c.base ** (c.offset - elapsedMs / 1000 - penaltySeconds(mistakes, version))))
}
export function makeBoard(difficulty: Difficulty, random = Math.random): Tile[] {
  const colors = shuffled(standardColors.filter(color => color !== 'white'), random)
  const symbols = shuffled(gameSymbols, random)
  if (difficulty === 'normal') return colors.slice(0, 9).map(color => ({ color, symbol: '' }))
  if (difficulty === 'pieman') return symbols.slice(0, 25).map(symbol => ({ color: 'white', symbol }))
  return shuffled(colors.slice(0, 5).flatMap(color => symbols.slice(0, 3).map(symbol => ({ color, symbol }))), random)
}
export interface Attempt { cell: number; target: number }
export interface State extends RunState { stage: 'memorize' | 'recall'; tiles: Tile[]; removed: number[]; revealed: number[]; target: number; mistakes: number; attempts: Attempt[] }
export const initialState: State = { phase: 'title', difficulty: 'normal', startedAt: 0, elapsedMs: 0, stage: 'memorize', tiles: [], removed: [], revealed: [], target: -1, mistakes: 0, attempts: [] }
export type Action = { type: 'menu' } | { type: 'difficulty'; difficulty: Difficulty } | { type: 'start'; now: number; random?: () => number }
  | { type: 'tick'; now: number } | { type: 'recall'; now: number; random?: () => number } | { type: 'input'; now: number; cell: number; target: number; random?: () => number }
const pick = (state: State, random = Math.random) => {
  const remaining = state.tiles.map((_, i) => i).filter(i => !state.removed.includes(i))
  return remaining[Math.floor(random() * remaining.length)] ?? -1
}
export function transition(state: State, action: Action): State {
  if (action.type === 'menu') return { ...initialState, difficulty: state.difficulty }
  if (action.type === 'difficulty') return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
  if (action.type === 'start') return state.phase !== 'active' ? { ...initialState, phase: 'active', difficulty: state.difficulty, startedAt: action.now, tiles: makeBoard(state.difficulty, action.random) } : state
  if (state.phase !== 'active' || action.now < state.startedAt + state.elapsedMs) return state
  const next = { ...state, elapsedMs: action.now - state.startedAt }
  if (action.type === 'recall' && next.stage === 'memorize') return { ...next, stage: 'recall', target: pick(next, action.random) }
  if (action.type !== 'input' || next.stage !== 'recall' || action.target !== next.target || !Number.isInteger(action.cell) || action.cell < 0 || action.cell >= next.tiles.length || next.removed.includes(action.cell)) return next
  const attempts = [...next.attempts, { cell: action.cell, target: next.target }]
  if (action.cell !== next.target) return { ...next, attempts, mistakes: next.mistakes + 1, revealed: [...new Set([...next.revealed, action.cell])] }
  const removed = [...next.removed, action.cell]
  const done = removed.length === next.tiles.length
  const completed = { ...next, attempts, removed, phase: done ? 'final' as const : 'active' as const }
  return { ...completed, target: done ? -1 : pick(completed, action.random) }
}
