import type { RunRecord } from '../../types/records.ts'
import { reactionScore } from '../../scoring/reactionScore.ts'

export type Difficulty = 'normal' | 'hard' | 'pieman'
export type CircleIndex = 0 | 1
export const difficulties = {
  normal: { name: 'Normal', bonus: 0, penalty: 1, description: 'A circle appears every second. Click the red circle when it appears, and ignore the white circles.' },
  hard: { name: 'Hard', bonus: 2, penalty: 1, description: 'A circle appears every second in distracting colors. Click only the red circle.' },
  pieman: { name: 'Pieman', bonus: 4, penalty: 2, description: 'Pairs of colored circles appear and disappear quite quickly. Find and click the single red circle.' },
} as const
export const SCORING_VERSION = 2
export const SCORING_TARGET_MS = 360
export const ROUND_COUNT = 5
export interface RoundResult { reactionMs: number; awardTenths: number; penaltyPoints: number; targetCircle: CircleIndex }
export type CirclesRecord = RunRecord<{ averageMs: number; rounds: RoundResult[] }>

export function roundHalfAwayFromZero(value: number): number {
  if (!Number.isFinite(value)) throw new Error('Expected a finite value')
  const magnitude = Math.abs(value)
  const tolerance = Number.EPSILON * Math.max(1, magnitude) * 2
  return Math.sign(value) * Math.floor(magnitude + 0.5 + tolerance) || 0
}

export function reactionAwardTenths(ms: number, mode: Difficulty, version = SCORING_VERSION): number {
  if (!Number.isFinite(ms) || ms < 0) throw new Error('Invalid reaction time')
  if (![1, 2].includes(version)) throw new Error('Unsupported scoring version')
  return roundHalfAwayFromZero((reactionScore(ms, version === 1 ? 300 : SCORING_TARGET_MS) + difficulties[mode].bonus) * 10)
}

export function runningTenths(rounds: readonly RoundResult[], currentPenalty = 0): number {
  return rounds.reduce((sum, r) => sum + r.awardTenths - r.penaltyPoints * 10, 0) - currentPenalty * 10
}
export function finalScore(rounds: readonly RoundResult[]): number { return Math.max(0, runningTenths(rounds)) / 10 }
export function averageReaction(rounds: readonly RoundResult[]): number {
  return rounds.reduce((sum, r) => sum + r.reactionMs, 0) / rounds.length
}

export type Phase = 'title' | 'waiting' | 'red' | 'round-result' | 'interrupted' | 'final'
export interface CirclesState {
  phase: Phase
  difficulty: Difficulty
  rounds: RoundResult[]
  penaltyPoints: number
  redOnset: number | null
  targetCircle: CircleIndex | null
}
export type Action = { type: 'difficulty'; difficulty: Difficulty } | { type: 'start' } | { type: 'continue' } | { type: 'retry' }
  | { type: 'menu' } | { type: 'interrupt' } | { type: 'red'; now: number; circle: CircleIndex } | { type: 'input'; now: number; circle: CircleIndex | null }
export function initialState(difficulty: Difficulty = 'normal'): CirclesState {
  return { phase: 'title', difficulty, rounds: [], penaltyPoints: 0, redOnset: null, targetCircle: null }
}
export function transition(state: CirclesState, action: Action): CirclesState {
  switch (action.type) {
    case 'menu': return state.phase === 'final' ? initialState(state.difficulty) : state
    case 'difficulty': return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
    case 'start': return state.phase === 'title' || state.phase === 'final' ? { ...initialState(state.difficulty), phase: 'waiting' } : state
    case 'continue': return state.phase === 'round-result' ? { ...state, phase: 'waiting', penaltyPoints: 0, redOnset: null, targetCircle: null } : state
    case 'retry': return state.phase === 'interrupted' ? { ...state, phase: 'waiting', penaltyPoints: 0, redOnset: null, targetCircle: null } : state
    case 'interrupt': return state.phase === 'waiting' || state.phase === 'red' ? { ...state, phase: 'interrupted', penaltyPoints: 0, redOnset: null, targetCircle: null } : state
    case 'red': return state.phase === 'waiting' ? { ...state, phase: 'red', redOnset: action.now, targetCircle: action.circle } : state
    case 'input': {
      if (action.circle === null) return state
      if (state.phase === 'waiting' || (state.phase === 'red' && action.circle !== state.targetCircle)) {
        return { ...state, penaltyPoints: state.penaltyPoints + difficulties[state.difficulty].penalty }
      }
      if (state.phase !== 'red' || state.redOnset === null || state.targetCircle === null || action.now < state.redOnset) return state
      const reactionMs = action.now - state.redOnset
      const rounds = [...state.rounds, { reactionMs, awardTenths: reactionAwardTenths(reactionMs, state.difficulty), penaltyPoints: state.penaltyPoints, targetCircle: state.targetCircle }]
      return { ...state, rounds, phase: rounds.length === ROUND_COUNT ? 'final' : 'round-result', redOnset: null, targetCircle: null }
    }
  }
}
