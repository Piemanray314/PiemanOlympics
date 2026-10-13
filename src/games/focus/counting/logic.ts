import { metadata } from './metadata.ts'
import { roundPoints, shuffled } from '../shared/run.ts'
import type { Difficulty, RunState } from '../shared/run.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const descriptions = { normal: 'Count the number of squares that turned blue.', hard: 'Bigger, Faster, Harder. Count blue only.', pieman: 'Photographic Counting?' }
export const points = { normal: 3, hard: 4, pieman: 6 }
export const softcapWins = 20
export const score = (cleared: number, mode: Difficulty) => roundPoints(points[mode] * (Math.min(cleared, softcapWins) + Math.max(0, cleared - softcapWins) / 10))
export type Color = 'white' | 'sky-blue' | 'lime' | 'light-red'
export const recallColors: Color[] = ['light-red', 'lime', 'sky-blue']
export const countFor = (round: number, mode: Difficulty) => mode === 'normal' ? 10 + (round - 1) * 0.5 : mode === 'hard' ? 12 + (round - 1) * 0.6 : 20 + round - 1
export const sizeFor = (round: number, mode: Difficulty) => mode === 'normal' ? round >= 24 ? 7 : round >= 10 ? 6 : round >= 3 ? 5 : 4
  : mode === 'hard' ? round >= 20 ? 7 : 6 : Math.min(9, Math.max(5, Math.ceil(Math.sqrt(countFor(round, mode)))))
export const finalSize = (mode: Difficulty) => mode === 'pieman' ? 9 : 7
export const maximumRounds = { normal: 82, hard: 67, pieman: 62 }
export const jitterLimit = (mode: Difficulty, version = SCORING_VERSION) => mode === 'normal' && version >= 3 ? 2 : 3
export const maxPoints = (mode: Difficulty) => score(maximumRounds[mode], mode)
export function makeBoard(round: number, mode: Difficulty, random = Math.random) {
  const size = sizeFor(round, mode)
  const jitter = mode === 'pieman' ? 0 : (random() < 0.5 ? -1 : 1) * random() * random() * jitterLimit(mode)
  const count = Math.max(0, Math.min(size ** 2, Math.round(countFor(round, mode) + jitter)))
  const indices = shuffled(Array.from({ length: size ** 2 }, (_, i) => i), random)
  const colors: Color[] = Array.from({ length: size ** 2 }, () => 'white')
  for (const i of indices.slice(0, count)) colors[i] = mode === 'pieman' ? recallColors[Math.floor(random() * 3)] : 'sky-blue'
  if (mode === 'hard' && round >= 10) {
    // Geometric continuation, without choosing the same cell twice.
    for (const i of shuffled(indices, random)) {
      if (random() >= 0.5) break
      colors[i] = 'lime'
    }
  }
  const asked = mode === 'pieman' ? recallColors[Math.floor(random() * 3)] : 'sky-blue'
  return { size, colors, asked, correct: String(colors.filter(color => color === asked).length) }
}
export interface State extends RunState {
  stage: 'blank' | 'flash' | 'wait' | 'answer'
  cleared: number
  size: number
  colors: Color[]
  asked: Color
  correct: string
  answer: string
  deadline: number
  reason: 'wrong' | 'timeout' | 'saturated' | null
  automaticRounds: number
  delayMs: number
}
export const initialState: State = { phase: 'title', difficulty: 'normal', startedAt: 0, elapsedMs: 0, stage: 'blank', cleared: 0, size: 4, colors: [], asked: 'sky-blue', correct: '', answer: '', deadline: 0, reason: null, automaticRounds: 0, delayMs: 0 }
export type Action = { type: 'menu' } | { type: 'difficulty'; difficulty: Difficulty } | { type: 'start'; now: number; random?: () => number }
  | { type: 'tick'; now: number; random?: () => number } | { type: 'answer'; value: string; now: number } | { type: 'confirm'; now: number; random?: () => number }
function board(state: State, now: number, random = Math.random): State {
  return { ...state, ...makeBoard(state.cleared + 1, state.difficulty, random), stage: 'blank', answer: '', deadline: now + 1000 }
}
function completeRound(state: State, completedAt: number, presentedAt: number, automatic: boolean, random = Math.random): State {
  const completed = { ...state, cleared: state.cleared + 1, automaticRounds: state.automaticRounds + (automatic ? 1 : 0) }
  if (state.size === finalSize(state.difficulty) && state.colors.every(color => color !== 'white')) {
    return { ...completed, phase: 'final', reason: 'saturated', elapsedMs: completedAt - state.startedAt }
  }
  // Credit a delayed callback at its original deadline, but present the next
  // board now so its flash cannot be skipped while the tab was in the background.
  return board({ ...completed, delayMs: state.delayMs + Math.max(0, presentedAt - completedAt) }, presentedAt, random)
}
export function transition(state: State, action: Action): State {
  if (action.type === 'menu') return { ...initialState, difficulty: state.difficulty }
  if (action.type === 'difficulty') return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
  if (action.type === 'start') return state.phase !== 'active' ? board({ ...initialState, phase: 'active', difficulty: state.difficulty, startedAt: action.now }, action.now, action.random) : state
  if (state.phase !== 'active' || action.now < state.startedAt + state.elapsedMs) return state
  let next: State = { ...state, elapsedMs: action.now - state.startedAt }
  while (next.phase === 'active' && action.now >= next.deadline) {
    if (next.stage === 'answer') {
      if (next.answer === next.correct) return completeRound(next, next.deadline, action.now, true, 'random' in action ? action.random : undefined)
      return { ...next, phase: 'final', reason: 'timeout', elapsedMs: next.deadline - next.startedAt }
    }
    else if (next.stage === 'blank') next = { ...next, stage: 'flash', deadline: next.deadline + 1000 }
    else if (next.stage === 'flash') next = { ...next, stage: 'wait', deadline: next.deadline + 1000 }
    else next = { ...next, stage: 'answer', deadline: next.deadline + 5000 }
  }
  if (next.phase !== 'active' || next.stage !== 'answer') return next
  if (action.type === 'answer') return { ...next, answer: action.value.replace(/[^0-9]/g, '') }
  if (action.type !== 'confirm') return next
  if (next.answer !== next.correct) return { ...next, phase: 'final', reason: 'wrong' }
  return completeRound(next, action.now, action.now, false, action.random)
}
