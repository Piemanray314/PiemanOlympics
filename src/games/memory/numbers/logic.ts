import { metadata } from './metadata.ts'
import { roundPoints } from '../shared/run.ts'
import type { Difficulty, RunState } from '../shared/run.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const descriptions = {
  normal: 'Quickly memorize the number shown on screen, then recall it.',
  hard: 'Well, can you retain it?',
  pieman: 'Prepare for Trouble! Make it Double!',
}
export const legacyConfig = { normal: { start: 1, increment: 1, points: 3 }, hard: { start: 5, increment: 0.5, points: 4 }, pieman: { start: 5, increment: 0.5, points: 6 } }
export const previousConfig = { ...legacyConfig, normal: { start: 1, increment: 0.5, points: 3 }, pieman: { start: 4, increment: 1, points: 6 } }
export const config = { ...previousConfig, pieman: { ...previousConfig.pieman, points: 10 } }
export const softcaps = { normal: 90, hard: 120, pieman: 150 }
export const maxPoints = { normal: 109, hard: 132, pieman: 165 }
export const maximumRounds = { normal: 94, hard: 60, pieman: 30 }
export const exposureMs = (round: number, difficulty: Difficulty) => Math.min(10, 3 + round * config[difficulty].increment) * 1000
export function score(completedRounds: number, difficulty: Difficulty, version = SCORING_VERSION) {
  if (version <= 3) return previousConfig[difficulty].points * completedRounds
  const raw = config[difficulty].points * completedRounds
  const soft = softcaps[difficulty]
  return roundPoints(Math.min(maxPoints[difficulty], Math.min(raw, soft) + Math.max(0, raw - soft) / 10))
}
export function minimumElapsedMs(completedRounds: number, difficulty: Difficulty, version = SCORING_VERSION, capped = false) {
  const rounds = completedRounds + (capped ? 0 : 1)
  const increment = (version === 1 ? legacyConfig : config)[difficulty].increment
  const increasing = Math.min(rounds, Math.ceil(7 / increment))
  const exposure = (increasing * 3 + increment * increasing * (increasing - 1) / 2 + (rounds - increasing) * 10) * 1000
  return exposure * (difficulty === 'normal' ? 1 : 2)
}
export interface State extends RunState {
  stage: 'memorize' | 'retain' | 'recall'
  completedRounds: number
  numbers: string[]
  selected: number
  answer: string
  deadline: number
  reason: 'wrong' | 'timeout' | 'cap' | null
  automaticRounds: number
  delayMs: number
}
export type Action = { type: 'difficulty'; difficulty: Difficulty } | { type: 'menu' } | { type: 'start'; now: number; random?: () => number }
  | { type: 'tick'; now: number; random?: () => number } | { type: 'answer'; value: string; now: number } | { type: 'confirm'; now: number; random?: () => number }
export const initialState: State = { phase: 'title', difficulty: 'normal', startedAt: 0, elapsedMs: 0, stage: 'memorize', completedRounds: 0, numbers: [], selected: 0, answer: '', deadline: 0, reason: null, automaticRounds: 0, delayMs: 0 }
function round(state: State, now: number, random = Math.random): State {
  const digits = config[state.difficulty].start + state.completedRounds
  const number = () => String(1 + Math.floor(random() * 9)) + Array.from({ length: digits - 1 }, () => Math.floor(random() * 10)).join('')
  return { ...state, stage: 'memorize', numbers: Array.from({ length: state.difficulty === 'pieman' ? 2 : 1 }, number), selected: state.difficulty === 'pieman' ? Math.floor(random() * 2) : 0,
    answer: '', deadline: now + exposureMs(state.completedRounds, state.difficulty) }
}
function win(state: State, now: number, random = Math.random): State {
  const next = { ...state, completedRounds: state.completedRounds + 1 }
  return next.completedRounds === maximumRounds[next.difficulty] ? { ...next, phase: 'final', reason: 'cap' } : round(next, now, random)
}
function advance(state: State, now: number, random = Math.random): State {
  let next = { ...state, elapsedMs: Math.max(state.elapsedMs, now - state.startedAt) }
  while (now >= next.deadline && next.phase === 'active') {
    if (next.stage === 'memorize') next = { ...next, stage: next.difficulty === 'normal' ? 'recall' : 'retain', deadline: next.deadline + (next.difficulty === 'normal' ? 10000 : exposureMs(next.completedRounds, next.difficulty)) }
    else if (next.stage === 'retain') next = { ...next, stage: 'recall', deadline: next.deadline + 10000 }
    else {
      if (next.answer === next.numbers[next.selected]) return win({ ...next,
        automaticRounds: next.automaticRounds + 1, delayMs: next.delayMs + Math.max(0, now - next.deadline) }, now, random)
      next = { ...next, phase: 'final', reason: 'timeout', elapsedMs: next.deadline - next.startedAt }
    }
  }
  return next
}
export function transition(state: State, action: Action): State {
  if (action.type === 'menu') return { ...initialState, difficulty: state.difficulty }
  if (action.type === 'difficulty') return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
  if (action.type === 'start') return state.phase !== 'active' ? round({ ...initialState, difficulty: state.difficulty, phase: 'active', startedAt: action.now }, action.now, action.random) : state
  if (state.phase !== 'active' || action.now < state.startedAt + state.elapsedMs) return state
  const next = advance(state, action.now, 'random' in action ? action.random : undefined)
  if (next.completedRounds !== state.completedRounds) return next
  if (next.phase !== 'active' || action.type === 'tick') return next
  if (next.stage !== 'recall') return next
  if (action.type === 'answer') return { ...next, answer: action.value.replace(/[^0-9]/g, '') }
  if (action.type === 'confirm') {
    if (next.answer !== next.numbers[next.selected]) return { ...next, phase: 'final', reason: 'wrong' }
    return win(next, action.now, action.random)
  }
  return next
}
