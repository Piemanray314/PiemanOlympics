import { standardColors } from '../../shared/colors.ts'
import { gameSymbols } from '../../shared/symbols.ts'
import { shuffle, type Difficulty } from '../shared/grid.ts'
import { elapsed, emptyRun, tenth, type RunState } from '../shared/run.ts'
import { metadata } from './metadata.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const config = { normal: { columns: 5, rows: 4, cap: 50, base: 1.1, offset: 2.5 }, hard: { columns: 6, rows: 5, cap: 75, base: 1.08, offset: 5 }, pieman: { columns: 8, rows: 6, cap: 100, base: 1.04, offset: 12 } } as const
export interface Cell { id: number; pair: number; color: typeof standardColors[number]; symbol: string }
export interface State extends RunState { cells: Cell[]; selected: number | null; mistakes: number; pairsMatched: number }
export const initialState: State = { ...emptyRun, cells: [], selected: null, mistakes: 0, pairsMatched: 0 }
export type Action = { type: 'difficulty'; difficulty: Difficulty } | { type: 'start'; now: number; random?: () => number } | { type: 'input'; id: number; now: number } | { type: 'tick'; now: number } | { type: 'menu' }
export function createBoard(difficulty: Difficulty, random: () => number = Math.random): Cell[] {
  const { columns, rows } = config[difficulty]
  const symbols = shuffle(gameSymbols, random)
  const colors = shuffle(standardColors, random)
  const pairs = Array.from({ length: columns * rows / 2 }, (_, pair) => ({ pair, symbol: difficulty === 'normal' ? symbols[0] : symbols[pair], color: difficulty === 'pieman' ? 'white' as const : colors[pair % colors.length] }))
  return shuffle(pairs.flatMap((pair) => [pair, pair]), random).map((cell, id) => ({ ...cell, id }))
}
export function score(elapsedMs: number, mistakes: number, difficulty: Difficulty, version: number = SCORING_VERSION) {
  const { cap } = config[difficulty]
  const { base, offset } = version === 1 ? { normal: { base: 1.1, offset: 3 }, hard: { base: 1.05, offset: 5 }, pieman: { base: 1.04, offset: 12 } }[difficulty] : config[difficulty]
  return tenth(Math.min(cap, cap * base ** (-elapsedMs / 1000 - mistakes + offset)))
}
export function transition(state: State, action: Action): State {
  if (action.type === 'menu') return { ...initialState, difficulty: state.difficulty }
  if (action.type === 'difficulty') return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
  if (action.type === 'start') return { ...initialState, difficulty: state.difficulty, phase: 'active', startedAt: action.now, cells: createBoard(state.difficulty, action.random) }
  if (state.phase !== 'active') return state
  const next = { ...state, elapsedMs: elapsed(state, action.now) }
  if (action.type === 'tick') return next
  const cell = state.cells.find((cell) => cell.id === action.id)
  if (!cell) return next
  if (state.selected === null) return { ...next, selected: cell.id }
  if (state.selected === cell.id) return { ...next, selected: null }
  const selected = state.cells.find((cell) => cell.id === state.selected)!
  if (selected.pair !== cell.pair) return { ...next, selected: null, mistakes: state.mistakes + 1 }
  const cells = state.cells.filter((item) => item.pair !== cell.pair)
  return { ...next, cells, selected: null, pairsMatched: state.pairsMatched + 1, phase: cells.length ? 'active' : 'final' }
}
export const descriptions = { normal: 'Eliminate all matching pairs on the board as fast as possible.', hard: 'More pairs!', pieman: 'Twenty-four white pairs. Try not to get lost in the sauce, buddy.' }
