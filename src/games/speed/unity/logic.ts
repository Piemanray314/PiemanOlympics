import { standardColors, type PrimaryColor } from '../../shared/colors.ts'
import { randomCells, RUN_DURATION_MS, shuffle, type Difficulty } from '../shared/grid.ts'
import { metadata } from './metadata.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const descriptions = {
  normal: 'Toggle all squares to the same color. Gets progressively more difficult.',
  hard: 'More squares and a better board :)',
  pieman: 'Sixteen squares and counting... :dizzy:',
} as const
export interface UnitySquare { cell: number; state: 0 | 1 }
export interface UnityBoard { number: number; size: number; colors: readonly [PrimaryColor, PrimaryColor]; squares: UnitySquare[] }
export interface UnityState {
  phase: 'title' | 'active' | 'final'
  difficulty: Difficulty
  deadline: number | null
  remainingMs: number
  completedBoards: number
  toggles: number
  board: UnityBoard | null
}
export function boardSettings(mode: Difficulty, completed: number) {
  const size = mode === 'normal' ? Math.min(7, 4 + Math.floor(completed / 5)) : mode === 'hard' ? Math.min(10, 6 + Math.floor(completed / 5)) : 10
  const count = mode === 'normal' ? 4 + Math.floor(completed / 2) : (mode === 'hard' ? 10 : 16) + completed
  return { size, count: Math.min(size * size, count) }
}
export function generateBoard(mode: Difficulty, completed: number, random: () => number = Math.random): UnityBoard {
  const { size, count } = boardSettings(mode, completed)
  const colors = shuffle(standardColors, random).slice(0, 2) as [PrimaryColor, PrimaryColor]
  let squares: UnitySquare[] = []
  for (let attempt = 0; attempt < 128; attempt++) {
    squares = randomCells(size, count, random).map((cell) => ({ cell, state: random() < 0.5 ? 0 : 1 }))
    if (squares.some((square) => square.state !== squares[0].state)) break
  }
  // Bounded fallback for an unlucky or deterministic RNG; never auto-complete.
  if (squares.every((square) => square.state === squares[0].state)) squares[squares.length - 1].state = squares[0].state === 0 ? 1 : 0
  return { number: completed + 1, size, colors, squares }
}
export function unityScore(completed: number, mode: Difficulty, version: number = SCORING_VERSION): number {
  if (![1, 2].includes(version)) throw new Error('Unsupported scoring version')
  const multiplier = version === 1 ? { normal: 10, hard: 14, pieman: 20 } : { normal: 14, hard: 20, pieman: 27 }
  return Math.floor(completed * multiplier[mode] / 10)
}
export function initialState(difficulty: Difficulty = 'normal'): UnityState {
  return { phase: 'title', difficulty, deadline: null, remainingMs: RUN_DURATION_MS, completedBoards: 0, toggles: 0, board: null }
}
export type Action = { type: 'difficulty'; difficulty: Difficulty } | { type: 'start'; now: number } | { type: 'tick'; now: number }
  | { type: 'input'; now: number; cell: number; boardNumber: number } | { type: 'menu' }
export function transition(state: UnityState, action: Action, random: () => number = Math.random): UnityState {
  if (action.type === 'menu') return state.phase === 'final' ? initialState(state.difficulty) : state
  if (action.type === 'difficulty') return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
  if (!Number.isFinite(action.now)) return state
  if (action.type === 'start') return state.phase === 'title' || state.phase === 'final'
    ? { ...initialState(state.difficulty), phase: 'active', deadline: action.now + RUN_DURATION_MS, board: generateBoard(state.difficulty, 0, random) } : state
  if (state.phase !== 'active' || state.deadline === null || !state.board) return state
  if (action.now >= state.deadline) return { ...state, phase: 'final', remainingMs: 0 }
  if (action.type === 'tick') return { ...state, remainingMs: state.deadline - action.now }
  if (action.boardNumber !== state.board.number || !state.board.squares.some((square) => square.cell === action.cell)) return state
  const squares = state.board.squares.map((square) => square.cell === action.cell ? { ...square, state: (1 - square.state) as 0 | 1 } : square)
  const complete = squares.every((square) => square.state === squares[0].state)
  const completedBoards = state.completedBoards + Number(complete)
  return {
    ...state, completedBoards, toggles: state.toggles + 1, remainingMs: state.deadline - action.now,
    board: complete ? generateBoard(state.difficulty, completedBoards, random) : { ...state.board, squares }
  }
}
