import type { RunRecord } from '../../types/records.ts'
import { reactionScore } from '../../scoring/reactionScore.ts'

export type Difficulty = 'normal' | 'hard' | 'pieman'
export type Quadrant = 0 | 1 | 2 | 3
export const difficulties = {
  normal: { name: 'Normal', bonus: 0, penalty: 1, description: 'Wait for one quadrant to turn red, then click it. The other quadrants stay blue.' },
  hard: { name: 'Hard', bonus: 2, penalty: 1, description: 'Find the red quadrant among distracting colors. All four colors appear together.' },
  pieman: { name: 'Pieman', bonus: 4, penalty: 2, description: 'Ignore the changing sets of colors. Click only when a red quadrant appears.' },
} as const
export const SCORING_VERSION = 3
export const SCORING_TARGET_MS = 300
export const ROUND_COUNT = 5
export interface RoundResult { reactionMs: number; awardTenths: number; penaltyPoints: number; targetQuadrant: Quadrant }
export type GridRecord = RunRecord<{ averageMs: number; rounds: RoundResult[] }>

export function roundHalfAwayFromZero(value: number): number {
  if (!Number.isFinite(value)) throw new Error('Expected a finite value')
  const magnitude = Math.abs(value)
  const tolerance = Number.EPSILON * Math.max(1, magnitude) * 2
  return Math.sign(value) * Math.floor(magnitude + 0.5 + tolerance) || 0
}

// Legacy version 1 anchors, retained only to validate its stored records.
const scoringAnchors = [[100, 110], [140, 100], [150, 90], [160, 80], [175, 70], [190, 60], [210, 50], [240, 40], [300, 30], [350, 20], [400, 10], [450, 0]] as const
export function reactionAwardTenths(ms: number, mode: Difficulty, version = SCORING_VERSION): number {
  if (!Number.isFinite(ms) || ms < 0) throw new Error('Invalid reaction time')
  if (![1, 2, 3].includes(version)) throw new Error('Unsupported scoring version')
  if (version >= 2) return roundHalfAwayFromZero((reactionScore(ms, version === 2 ? 250 : SCORING_TARGET_MS) + difficulties[mode].bonus) * 10)
  let base = ms <= 100 ? 110 : (450 - ms) / 5
  for (let i = 1; i < scoringAnchors.length; i++) {
    const [endMs, endAward] = scoringAnchors[i]
    if (ms > 100 && ms <= endMs) {
      const [startMs, startAward] = scoringAnchors[i - 1]
      base = startAward + (endAward - startAward) * (ms - startMs) / (endMs - startMs)
      break
    }
  }
  return roundHalfAwayFromZero(base + difficulties[mode].bonus * 10)
}

export function quadrantAtPoint(x: number, y: number, width: number, height: number): Quadrant | null {
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0 || x < 0 || y < 0 || x >= width || y >= height) return null
  return ((y >= height / 2 ? 2 : 0) + (x >= width / 2 ? 1 : 0)) as Quadrant
}
export function runningTenths(rounds: readonly RoundResult[], currentPenalty = 0): number {
  return rounds.reduce((sum, r) => sum + r.awardTenths - r.penaltyPoints * 10, 0) - currentPenalty * 10
}
export function finalScore(rounds: readonly RoundResult[]): number { return Math.max(0, runningTenths(rounds)) / 10 }
export function averageReaction(rounds: readonly RoundResult[]): number {
  return rounds.reduce((sum, r) => sum + r.reactionMs, 0) / rounds.length
}

export type Phase = 'title' | 'waiting' | 'red' | 'round-result' | 'interrupted' | 'final'
export interface GridState {
  phase: Phase
  difficulty: Difficulty
  rounds: RoundResult[]
  penaltyPoints: number
  redOnset: number | null
  targetQuadrant: Quadrant | null
}
export type Action = { type: 'difficulty'; difficulty: Difficulty } | { type: 'start' } | { type: 'continue' } | { type: 'retry' }
  | { type: 'menu' } | { type: 'interrupt' } | { type: 'red'; now: number; quadrant: Quadrant } | { type: 'input'; now: number; quadrant: Quadrant }
export function initialState(difficulty: Difficulty = 'normal'): GridState {
  return { phase: 'title', difficulty, rounds: [], penaltyPoints: 0, redOnset: null, targetQuadrant: null }
}
export function transition(state: GridState, action: Action): GridState {
  switch (action.type) {
    case 'menu': return state.phase === 'final' ? initialState(state.difficulty) : state
    case 'difficulty': return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
    case 'start': return state.phase === 'title' || state.phase === 'final' ? { ...initialState(state.difficulty), phase: 'waiting' } : state
    case 'continue': return state.phase === 'round-result' ? { ...state, phase: 'waiting', penaltyPoints: 0, redOnset: null, targetQuadrant: null } : state
    case 'retry': return state.phase === 'interrupted' ? { ...state, phase: 'waiting', penaltyPoints: 0, redOnset: null, targetQuadrant: null } : state
    case 'interrupt': return state.phase === 'waiting' || state.phase === 'red' ? { ...state, phase: 'interrupted', penaltyPoints: 0, redOnset: null, targetQuadrant: null } : state
    case 'red': return state.phase === 'waiting' ? { ...state, phase: 'red', redOnset: action.now, targetQuadrant: action.quadrant } : state
    case 'input': {
      if (state.phase === 'waiting' || (state.phase === 'red' && action.quadrant !== state.targetQuadrant)) {
        return { ...state, penaltyPoints: state.penaltyPoints + difficulties[state.difficulty].penalty }
      }
      if (state.phase !== 'red' || state.redOnset === null || state.targetQuadrant === null || action.now < state.redOnset) return state
      const reactionMs = action.now - state.redOnset
      const rounds = [...state.rounds, { reactionMs, awardTenths: reactionAwardTenths(reactionMs, state.difficulty), penaltyPoints: state.penaltyPoints, targetQuadrant: state.targetQuadrant }]
      return { ...state, rounds, phase: rounds.length === ROUND_COUNT ? 'final' : 'round-result', redOnset: null, targetQuadrant: null }
    }
  }
}
