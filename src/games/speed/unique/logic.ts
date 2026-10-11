import { secondaryColors, standardColors, type GameColor } from '../../shared/colors.ts'
import { randomCells, RUN_DURATION_MS, shuffle, type Difficulty } from '../shared/grid.ts'
import { metadata } from './metadata.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const descriptions = {
  normal: 'Find the lone singular square. All other squares share colors with at least one other.',
  hard: 'There\'s always a couple now.',
  pieman: 'So many couples !! Love is in the air- :bigflush:',
} as const
export interface UniqueSquare { cell: number; color: GameColor }
export interface UniqueBoard { number: number; size: number; squares: UniqueSquare[]; correctCell: number }
export interface UniqueState {
  phase: 'title' | 'active' | 'frozen' | 'final'
  difficulty: Difficulty
  deadline: number | null
  remainingMs: number
  completedBoards: number
  wrongAnswers: number
  frozenUntil: number | null
  wrongCell: number | null
  board: UniqueBoard | null
}
export function boardSettings(mode: Difficulty, boardNumber: number) {
  const desired = (mode === 'normal' ? 3 : mode === 'hard' ? 10 : 20) + boardNumber - 1
  const size = mode === 'normal' ? desired >= 36 ? 8 : desired >= 20 ? 7 : 6
    : mode === 'hard' ? desired >= 60 ? 10 : desired >= 50 ? 9 : 8 : 10
  return { size, count: Math.min(size * size, desired) }
}
export function generateBoard(mode: Difficulty, boardNumber: number, random: () => number = Math.random): UniqueBoard {
  const { size, count } = boardSettings(mode, boardNumber)
  const pool = shuffle<GameColor>(mode === 'pieman' ? [...standardColors, ...secondaryColors] : standardColors, random)
  const colors: GameColor[] = [pool[0]]
  const pairs = mode === 'pieman' ? 3 : mode === 'hard' ? 1 : 0
  for (let i = 1; i <= pairs; i++) colors.push(pool[i], pool[i])
  const remaining = count - colors.length
  const minimum = pairs > 0 ? 3 : 2
  const maxGroups = Math.min(pool.length - pairs - 1, Math.floor(remaining / minimum))
  // Count all distinct colors, including the singleton and reserved pair.
  // Tiny boards must still fit at least one repeated non-target color.
  const minGroups = mode === 'pieman' ? 1 : Math.min(maxGroups, Math.max(1, Math.floor(Math.sqrt(count)) - pairs - 1))
  const groups = minGroups + Math.floor(random() * (maxGroups - minGroups + 1))
  const counts = Array.from({ length: groups }, () => minimum)
  for (let i = groups * minimum; i < remaining; i++) counts[Math.floor(random() * groups)]++
  counts.forEach((amount, i) => { for (let j = 0; j < amount; j++) colors.push(pool[pairs + 1 + i]) })
  const cells = randomCells(size, count, random)
  const ordered = shuffle(colors, random)
  const squares = cells.map((cell, i) => ({ cell, color: ordered[i] }))
  return { number: boardNumber, size, squares, correctCell: squares.find((square) => square.color === pool[0])!.cell }
}
export function uniqueScoreTenths(completed: number, wrong: number, mode: Difficulty, version: number = SCORING_VERSION): number {
  if (![1, 2].includes(version)) throw new Error('Unsupported scoring version')
  const multiplier = version === 1 ? { normal: 6, hard: 10, pieman: 14 } : { normal: 10, hard: 17, pieman: 35 }
  return completed * multiplier[mode] - wrong * 10
}
export function finalScore(completed: number, wrong: number, mode: Difficulty, version: number = SCORING_VERSION): number { return Math.max(0, uniqueScoreTenths(completed, wrong, mode, version)) / 10 }
export function initialState(difficulty: Difficulty = 'normal'): UniqueState {
  return { phase: 'title', difficulty, deadline: null, remainingMs: RUN_DURATION_MS, completedBoards: 0, wrongAnswers: 0, frozenUntil: null, wrongCell: null, board: null }
}
export type Action = { type: 'difficulty'; difficulty: Difficulty } | { type: 'start'; now: number } | { type: 'tick'; now: number }
  | { type: 'input'; now: number; cell: number; boardNumber: number } | { type: 'menu' }
export function transition(state: UniqueState, action: Action, random: () => number = Math.random): UniqueState {
  if (action.type === 'menu') return state.phase === 'final' ? initialState(state.difficulty) : state
  if (action.type === 'difficulty') return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
  if (!Number.isFinite(action.now)) return state
  if (action.type === 'start') return state.phase === 'title' || state.phase === 'final'
    ? { ...initialState(state.difficulty), phase: 'active', deadline: action.now + RUN_DURATION_MS, board: generateBoard(state.difficulty, 1, random) } : state
  if (!['active', 'frozen'].includes(state.phase) || state.deadline === null || !state.board) return state
  if (action.now >= state.deadline) return { ...state, phase: 'final', remainingMs: 0, frozenUntil: null }
  if (state.phase === 'frozen') {
    if (action.type === 'tick' && state.frozenUntil !== null && action.now >= state.frozenUntil) return {
      ...state, phase: 'active', frozenUntil: null, wrongCell: null,
      remainingMs: state.deadline - action.now, board: generateBoard(state.difficulty, state.completedBoards + state.wrongAnswers + 1, random)
    }
    return action.type === 'tick' ? { ...state, remainingMs: state.deadline - action.now } : state
  }
  if (action.type === 'tick') return { ...state, remainingMs: state.deadline - action.now }
  if (action.boardNumber !== state.board.number || !state.board.squares.some((square) => square.cell === action.cell)) return state
  if (action.cell !== state.board.correctCell) return {
    ...state, phase: 'frozen', wrongAnswers: state.wrongAnswers + 1,
    wrongCell: action.cell, frozenUntil: action.now + 1000, remainingMs: state.deadline - action.now
  }
  const completedBoards = state.completedBoards + 1
  return {
    ...state, completedBoards, remainingMs: state.deadline - action.now,
    board: generateBoard(state.difficulty, completedBoards + state.wrongAnswers + 1, random)
  }
}
