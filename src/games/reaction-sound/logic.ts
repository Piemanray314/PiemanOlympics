import type { RunRecord } from '../../types/records.ts'
import { reactionScore } from '../../scoring/reactionScore.ts'

export type Difficulty = 'normal' | 'hard' | 'pieman'
export const difficulties = {
  normal: { name: 'Normal', bonus: 0, penalty: 1, description: 'Listen for Pop, then click anywhere in the playfield. It plays once after a random 1–6 second wait.' },
  hard: { name: 'Hard', bonus: 2, penalty: 1, description: 'Ignore distracting sounds and react to Pop. Sounds play every 0.8–2 seconds, with Pop in positions 1–5.' },
  pieman: { name: 'Pieman', bonus: 4, penalty: 2, description: 'React to the second Pop, not the first. Sounds play every 0.5–1.5 seconds and can overlap.' },
} as const
export const SCORING_VERSION = 1
export const SCORING_TARGET_MS = 220
export const ROUND_COUNT = 5
export interface RoundResult { reactionMs: number; awardTenths: number; penaltyPoints: number; timingMethod: TimingMethod }
export type SoundRecord = RunRecord<{ averageMs: number; rounds: RoundResult[] }>

// Explicit symmetric tie behavior. Tolerance only covers binary representation error.
export function roundHalfAwayFromZero(value: number): number {
  if (!Number.isFinite(value)) throw new Error('Expected a finite value')
  const magnitude = Math.abs(value)
  const tolerance = Number.EPSILON * Math.max(1, magnitude) * 2
  return Math.sign(value) * Math.floor(magnitude + 0.5 + tolerance) || 0
}

export type TimingMethod = 'output-timestamp' | 'estimated-output'
export function reactionAwardTenths(ms: number, mode: Difficulty): number {
  if (!Number.isFinite(ms) || ms < 0) throw new Error('Invalid reaction time')
  return roundHalfAwayFromZero((reactionScore(ms, SCORING_TARGET_MS) + difficulties[mode].bonus) * 10)
}

export function runningTenths(rounds: readonly RoundResult[], currentPenalty = 0): number {
  return rounds.reduce((sum, r) => sum + r.awardTenths - r.penaltyPoints * 10, 0) - currentPenalty * 10
}
export function finalScore(rounds: readonly RoundResult[]): number { return Math.max(0, runningTenths(rounds)) / 10 }
export function averageReaction(rounds: readonly RoundResult[]): number {
  return rounds.reduce((sum, r) => sum + r.reactionMs, 0) / rounds.length
}

export type Phase = 'title' | 'preparing' | 'waiting' | 'round-result' | 'interrupted' | 'final'
export interface SoundState { phase: Phase; difficulty: Difficulty; rounds: RoundResult[]; penaltyPoints: number }
export type Action = { type: 'difficulty'; difficulty: Difficulty } | { type: 'start' } | { type: 'continue' } | { type: 'retry' }
  | { type: 'ready' } | { type: 'menu' } | { type: 'interrupt' }
  | { type: 'input'; reactionMs: number; timingMethod: TimingMethod }
export function initialState(difficulty: Difficulty = 'normal'): SoundState {
  return { phase: 'title', difficulty, rounds: [], penaltyPoints: 0 }
}
export function transition(state: SoundState, action: Action): SoundState {
  switch (action.type) {
    case 'difficulty': return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
    case 'start': return state.phase === 'title' || state.phase === 'final' ? { ...initialState(state.difficulty), phase: 'preparing' } : state
    case 'continue': return state.phase === 'round-result' ? { ...state, phase: 'preparing', penaltyPoints: 0 } : state
    case 'retry': return state.phase === 'interrupted' ? { ...state, phase: 'preparing', penaltyPoints: 0 } : state
    case 'ready': return state.phase === 'preparing' ? { ...state, phase: 'waiting' } : state
    case 'interrupt': return state.phase === 'preparing' || state.phase === 'waiting' ? { ...state, phase: 'interrupted', penaltyPoints: 0 } : state
    case 'menu': return state.phase === 'final' ? initialState(state.difficulty) : state
    case 'input': {
      if (state.phase !== 'waiting' || !Number.isFinite(action.reactionMs)) return state
      if (action.reactionMs < 0) return { ...state, penaltyPoints: state.penaltyPoints + difficulties[state.difficulty].penalty }
      const rounds = [...state.rounds, { reactionMs: action.reactionMs, awardTenths: reactionAwardTenths(action.reactionMs, state.difficulty), penaltyPoints: state.penaltyPoints, timingMethod: action.timingMethod }]
      return { ...state, rounds, phase: rounds.length === ROUND_COUNT ? 'final' : 'round-result' }
    }
  }
}

