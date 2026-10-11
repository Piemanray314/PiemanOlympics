import { standardColors } from '../../shared/colors.ts'
import { gameSymbols, letterNumberSymbols } from '../../shared/symbols.ts'
import { shuffle, type Difficulty } from '../shared/grid.ts'
import { elapsed, emptyRun, tenth, type RunState } from '../shared/run.ts'
import { metadata } from './metadata.ts'

export const SCORING_VERSION: number = metadata.scoringVersion





export const config = { normal: { columns: 3, rows: 4, cap: 50, base: 1.08, offset: 3 }, hard: { columns: 5, rows: 4, cap: 80, base: 1.12, offset: 6 }, pieman: { columns: 6, rows: 5, cap: 100, base: 1.08, offset: 10 } } as const
export interface Cell { id: number; color: typeof standardColors[number]; symbol: string }
export interface State extends RunState { cells: Cell[]; target: number; mistakes: number; removed: number }
export const initialState: State = { ...emptyRun, cells: [], target: -1, mistakes: 0, removed: 0 }
export type Action = { type: 'difficulty'; difficulty: Difficulty } | { type: 'start'; now: number; random?: () => number } | { type: 'input'; id: number; now: number; random?: () => number } | { type: 'tick'; now: number } | { type: 'menu' }
export function createBoard(difficulty: Difficulty, random: () => number = Math.random): Cell[] {
  const { columns, rows } = config[difficulty]
  const symbols = shuffle(difficulty === 'pieman' ? [...gameSymbols, ...letterNumberSymbols] : gameSymbols, random)
  const colors = shuffle(standardColors, random).slice(0, difficulty === 'normal' ? 3 : 10)
  // Balanced shuffled assignment guarantees the requested palette is represented.
  const assignedColors = shuffle(Array.from({ length: columns * rows }, (_, i) => colors[i % colors.length]), random)
  return Array.from({ length: columns * rows }, (_, id) => ({ id, symbol: symbols[id], color: difficulty === 'pieman' ? 'white' : assignedColors[id] }))
}
function target(cells: Cell[], random: () => number) { return cells.length ? cells[Math.floor(random() * cells.length)].id : -1 }
export function score(elapsedMs: number, mistakes: number, difficulty: Difficulty) {
  const { cap, base, offset } = config[difficulty]
  return tenth(Math.min(cap, cap * base ** (-elapsedMs / 1000 - mistakes + offset)))
}
export function transition(state: State, action: Action): State {
  if (action.type === 'menu') return { ...initialState, difficulty: state.difficulty }
  if (action.type === 'difficulty') return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
  if (action.type === 'start') {
    const random = action.random ?? Math.random
    const cells = createBoard(state.difficulty, random)
    return { ...initialState, difficulty: state.difficulty, phase: 'active', startedAt: action.now, cells, target: target(cells, random) }
  }
  if (state.phase !== 'active') return state
  const next = { ...state, elapsedMs: elapsed(state, action.now) }
  if (action.type === 'tick') return next
  if (!state.cells.some((cell) => cell.id === action.id)) return next
  if (action.id !== state.target) return { ...next, mistakes: state.mistakes + 1 }
  const cells = state.cells.filter((cell) => cell.id !== state.target)
  return { ...next, cells, removed: state.removed + 1, target: target(cells, action.random ?? Math.random), phase: cells.length ? 'active' : 'final' }
}
export const descriptions = { normal: 'Identify the square that matches the square on top and click click it.', hard: 'More squares!', pieman: 'Guess what? MORE SQUARES !!' }
