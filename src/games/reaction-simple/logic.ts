import type { RunRecord } from '../../types/records.ts'
import { reactionScore } from '../../scoring/reactionScore.ts'

export type Difficulty = 'normal' | 'hard' | 'pieman'
export const difficulties = {
  normal: { name: 'Normal', bonus: 0, penalty: 1, description: 'Wait for the screen to turn red, then react as quickly as possible. Nothin\' special.' },
  hard: { name: 'Hard', bonus: 2, penalty: 1, description: 'Ignore the changing colors and click only when the screen turns red.' },
  pieman: { name: 'Pieman', bonus: 4, penalty: 2, description: 'More unpredictable timing and color changes.' },
} as const
export const SCORING_VERSION = 4
export const SCORING_TARGET_MS = 200
export const ROUND_COUNT = 5
export interface RoundResult { reactionMs: number; awardTenths: number; penaltyPoints: number }
export type ReactionRecord = RunRecord<{ averageMs: number; rounds: RoundResult[] }>

// Explicit symmetric tie behavior. Tolerance only covers binary representation error.
export function roundHalfAwayFromZero(value: number): number {
  if (!Number.isFinite(value)) throw new Error('Expected a finite value')
  const magnitude = Math.abs(value)
  const tolerance = Number.EPSILON * Math.max(1, magnitude) * 2
  return Math.sign(value) * Math.floor(magnitude + 0.5 + tolerance) || 0
}

export function reactionAwardTenths(t: number, mode: Difficulty, version = SCORING_VERSION): number {
  if (!Number.isFinite(t) || t < 0) throw new Error('Invalid reaction time')
  if (![1, 2, 3, 4].includes(version)) throw new Error('Unsupported scoring version')
  if (version === 4) return roundHalfAwayFromZero((reactionScore(t, SCORING_TARGET_MS) + difficulties[mode].bonus) * 10)
  // Algebraically identical to the specified points formula, calculated directly
  // in tenths to avoid cancellation around exact half-tenth boundaries.
  let baseTenths = version === 1
    ? t <= 100 ? 130 : t <= 160 ? 230 - t : (300 - t) / 2
    : t <= 100 ? 110 : t <= 130 ? 110 - (t - 100) / 3 : t <= 160 ? 230 - t : (300 - t) / 2
  if (version === 3 && t > 220) {
    baseTenths = t <= 300 ? 40 - (t - 220) / 4 : (400 - t) / 5
  }
  return roundHalfAwayFromZero(baseTenths + difficulties[mode].bonus * 10)
}

export function runningTenths(rounds: readonly RoundResult[], currentPenalty = 0): number {
  return rounds.reduce((sum, r) => sum + r.awardTenths - r.penaltyPoints * 10, 0) - currentPenalty * 10
}
export function finalScore(rounds: readonly RoundResult[]): number { return Math.max(0, runningTenths(rounds)) / 10 }
export function averageReaction(rounds: readonly RoundResult[]): number {
  return rounds.reduce((sum, r) => sum + r.reactionMs, 0) / rounds.length
}

export type Phase = 'title' | 'waiting' | 'red' | 'round-result' | 'interrupted' | 'final'
export interface ReactionState {
  phase: Phase
  difficulty: Difficulty
  rounds: RoundResult[]
  penaltyPoints: number
  redOnset: number | null
}
export type Action = { type: 'difficulty'; difficulty: Difficulty } | { type: 'start' } | { type: 'continue' } | { type: 'retry' }
  | { type: 'menu' } | { type: 'interrupt' } | { type: 'red'; now: number } | { type: 'input'; now: number }
export function initialState(difficulty: Difficulty = 'normal'): ReactionState {
  return { phase: 'title', difficulty, rounds: [], penaltyPoints: 0, redOnset: null }
}
export function transition(state: ReactionState, action: Action): ReactionState {
  switch (action.type) {
    case 'menu': return state.phase === 'final' ? initialState(state.difficulty) : state
    case 'difficulty': return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
    case 'start': return state.phase === 'title' || state.phase === 'final' ? { ...initialState(state.difficulty), phase: 'waiting' } : state
    case 'continue': return state.phase === 'round-result' ? { ...state, phase: 'waiting', penaltyPoints: 0, redOnset: null } : state
    case 'retry': return state.phase === 'interrupted' ? { ...state, phase: 'waiting', penaltyPoints: 0, redOnset: null } : state
    case 'interrupt': return state.phase === 'waiting' || state.phase === 'red' ? { ...state, phase: 'interrupted', penaltyPoints: 0, redOnset: null } : state
    case 'red': return state.phase === 'waiting' ? { ...state, phase: 'red', redOnset: action.now } : state
    case 'input': {
      if (state.phase === 'waiting') return { ...state, penaltyPoints: state.penaltyPoints + difficulties[state.difficulty].penalty }
      if (state.phase !== 'red' || state.redOnset === null || action.now < state.redOnset) return state
      const reactionMs = action.now - state.redOnset
      const rounds = [...state.rounds, { reactionMs, awardTenths: reactionAwardTenths(reactionMs, state.difficulty), penaltyPoints: state.penaltyPoints }]
      return { ...state, rounds, phase: rounds.length === ROUND_COUNT ? 'final' : 'round-result', redOnset: null }
    }
  }
}
