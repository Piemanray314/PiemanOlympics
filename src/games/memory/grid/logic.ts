import { metadata } from './metadata.ts'
import { shuffled } from '../shared/run.ts'
import type { Difficulty, RunState } from '../shared/run.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const descriptions = {
  normal: 'Memorize and recall the squares that appear on screen. Lose after 3 incorrect guesses.',
  hard: 'Start at "S" and end at "E."',
  pieman: 'Full alternate. Green first.',
}
export const points = { normal: 3, hard: 4, pieman: 6 }
export const maxPoints = { normal: 96, hard: 128, pieman: 192 }
export const score = (cleared: number, difficulty: Difficulty) => cleared * points[difficulty]
export function boardSize(count: number) { return count <= 7 ? 4 : count <= 10 ? 5 : count <= 14 ? 6 : count <= 20 ? 7 : count <= 28 ? 8 : 9 }
export interface Board { targets: number[]; green: number[]; start: number; end: number; size: number }
export function makeBoard(count: number, difficulty: Difficulty, random = Math.random): Board {
  const size = boardSize(count)
  const targets = shuffled(Array.from({ length: size * size }, (_, i) => i), random).slice(0, count)
  return { size, targets, green: difficulty === 'pieman' ? targets.slice(0, Math.ceil(count / 2)) : [], start: difficulty === 'hard' ? targets[0] : -1, end: difficulty === 'hard' ? targets[1] : -1 }
}
export interface State extends RunState, Board {
  stage: 'blank' | 'show' | 'recall' | 'success' | 'reveal'
  cleared: number
  selected: number[]
  wrong: number[]
  inputs: number[]
  mistakes: number
  deadline: number
  flash: number
  flashUntil: number
  reason: 'mistakes' | 'order' | 'complete' | null
}
export const initialState: State = { phase: 'title', difficulty: 'normal', startedAt: 0, elapsedMs: 0, stage: 'blank', cleared: 0, size: 4, targets: [], green: [], start: -1, end: -1,
  selected: [], wrong: [], inputs: [], mistakes: 0, deadline: 0, flash: -1, flashUntil: 0, reason: null }
export type Action = { type: 'menu' } | { type: 'difficulty'; difficulty: Difficulty } | { type: 'start'; now: number; random?: () => number }
  | { type: 'tick'; now: number; random?: () => number } | { type: 'continue'; now: number } | { type: 'input'; now: number; cell: number; board: number }
function nextBoard(state: State, now: number, random = Math.random): State {
  return { ...state, ...makeBoard(5 + state.cleared, state.difficulty, random), stage: 'blank', selected: [], wrong: [], inputs: [], mistakes: 0, deadline: now + 1000, flash: -1, flashUntil: 0 }
}
function advance(state: State, now: number, random = Math.random): State {
  let next: State = { ...state, elapsedMs: now - state.startedAt, flash: now >= state.flashUntil ? -1 : state.flash }
  if (next.stage === 'success' && now >= next.deadline) return next.cleared === 32 ? { ...next, stage: 'reveal', reason: 'complete' } : nextBoard(next, now, random)
  if (next.stage === 'blank' && now >= next.deadline) next = { ...next, stage: 'show', deadline: next.deadline + 2000 }
  if (next.stage === 'show' && now >= next.deadline) next = { ...next, stage: 'recall' }
  return next
}
export function transition(state: State, action: Action): State {
  if (action.type === 'menu') return { ...initialState, difficulty: state.difficulty }
  if (action.type === 'difficulty') return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
  if (action.type === 'start') return state.phase !== 'active' ? nextBoard({ ...initialState, difficulty: state.difficulty, phase: 'active', startedAt: action.now }, action.now, action.random) : state
  if (state.phase !== 'active' || action.now < state.startedAt + state.elapsedMs) return state
  const next = advance(state, action.now, action.type === 'tick' ? action.random : undefined)
  if (action.type === 'continue' && next.stage === 'reveal') return { ...next, phase: 'final' }
  if (action.type !== 'input' || next.stage !== 'recall' || action.board !== next.cleared || !Number.isInteger(action.cell) || action.cell < 0 || action.cell >= next.size ** 2 || next.selected.includes(action.cell) || next.wrong.includes(action.cell)) return next
  const cell = action.cell
  const inputs = [...next.inputs, cell]
  const correct = next.targets.includes(cell)
  if (next.difficulty === 'hard' && ((next.selected.length === 0 && cell !== next.start) || (cell === next.end && next.selected.length !== next.targets.length - 1))) return { ...next, inputs, stage: 'reveal', reason: 'order' }
  const wrongColor = next.difficulty === 'pieman' && correct && next.green.includes(cell) !== (next.selected.length % 2 === 0)
  if (!correct || wrongColor) {
    const mistakes = next.mistakes + 1
    return { ...next, inputs, mistakes, wrong: correct ? next.wrong : [...next.wrong, cell], flash: wrongColor ? cell : -1, flashUntil: action.now + 300,
      stage: mistakes === 3 ? 'reveal' : 'recall', reason: mistakes === 3 ? 'mistakes' : null }
  }
  const selected = [...next.selected, cell]
  const complete = selected.length === next.targets.length
  return { ...next, inputs, selected, cleared: next.cleared + (complete ? 1 : 0), stage: complete ? 'success' : 'recall', deadline: action.now + 1000 }
}
