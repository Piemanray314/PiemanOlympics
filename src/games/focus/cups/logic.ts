import { metadata } from './metadata.ts'
import type { Difficulty, RunState } from '../shared/run.ts'
import { roundPoints } from '../shared/run.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const descriptions = { normal: 'Keep track of the gray dot as the cups are shuffled.', hard: "It's trivial with only a few cups.", pieman: 'ICUP' }
export const points = { normal: 2, hard: 4, pieman: 6 }
export const softcapWins = (mode: Difficulty) => mode === 'normal' ? 25 : 20
export const maxPoints = { normal: 60, hard: 100, pieman: 150 }
export const maximumWins = { normal: 75, hard: 70, pieman: 70 }
export function score(wins: number, mode: Difficulty, version = SCORING_VERSION) {
  const raw = roundPoints(points[mode] * (Math.min(wins, softcapWins(mode)) + Math.max(0, wins - softcapWins(mode)) / 10))
  return version < 4 ? raw : Math.min(maxPoints[mode], raw)
}
export const CUP_DIAMETER = 0.65
export interface Settings { cups: number; shuffles: number; adjacentMs: number; restMs: number }
export function settings(round: number, mode: Difficulty): Settings {
  const normal = mode === 'normal'
  const shuffles = normal ? round <= 4 ? round + 2 : round <= 11 ? 6 + (round - 4) * 2 : 20 + (round - 11) * 3 : 5 + (round - 1) * 3
  return { cups: normal ? shuffles >= 20 ? 5 : shuffles >= 6 ? 4 : 3 : shuffles > 40 ? 7 : shuffles >= 21 ? 6 : 5,
    shuffles, adjacentMs: (normal ? 500 : 400) / 1.1 ** (round - 1), restMs: (normal ? 200 : 150) * 0.9 ** (round - 1) }
}
export interface Swap { a: number; b: number; up: boolean }
export const swapLength = (swap: Swap) => Math.abs(swap.a - swap.b) + (Math.abs(swap.a - swap.b) === 1 ? 0 : 2 * CUP_DIAMETER)
export const swapDuration = (swap: Swap, c: Settings, version = SCORING_VERSION) => c.adjacentMs * (version === 1 ? swapLength(swap) : 1)
export const revealMs = (round: number) => 1000 / 1.1 ** (round - 1)
// Constant distance per millisecond, including the vertical detours.
export function swapPosition(from: number, to: number, up: boolean, fraction: number) {
  const delta = Math.abs(to - from)
  const sign = Math.sign(to - from)
  const y = up ? -CUP_DIAMETER : CUP_DIAMETER
  if (delta === 1) return { x: from + sign * fraction, y: 0 }
  const distance = Math.max(0, Math.min(1, fraction)) * (delta + 2 * CUP_DIAMETER)
  if (distance < CUP_DIAMETER) return { x: from, y: y * distance / CUP_DIAMETER }
  if (distance < CUP_DIAMETER + delta) return { x: from + sign * (distance - CUP_DIAMETER), y }
  return { x: to, y: y * (1 - (distance - CUP_DIAMETER - delta) / CUP_DIAMETER) }
}
export interface State extends RunState {
  stage: 'show-dot' | 'fade-in' | 'shuffle' | 'rest' | 'choose' | 'fade-out' | 'reveal'
  wins: number
  positions: number[]
  swaps: Swap[]
  shuffle: number
  gray: number
  red: number | null
  asked: 'gray' | 'red'
  selected: number | null
  deadline: number
  won: boolean
}
export const initialState: State = { phase: 'title', difficulty: 'normal', startedAt: 0, elapsedMs: 0, stage: 'fade-in', wins: 0, positions: [], swaps: [], shuffle: 0, gray: 0, red: null, asked: 'gray', selected: null, deadline: 0, won: false }
export type Action = { type: 'menu' } | { type: 'difficulty'; difficulty: Difficulty } | { type: 'start'; now: number; random?: () => number }
  | { type: 'tick'; now: number; random?: () => number } | { type: 'input'; now: number; id: number; round: number; random?: () => number }
function board(state: State, now: number, random = Math.random): State {
  const c = settings(state.wins + 1, state.difficulty)
  const gray = state.wins === 0 ? Math.floor(c.cups / 2) : Math.floor(random() * c.cups)
  const other = Array.from({ length: c.cups }, (_, i) => i).filter(i => i !== gray)
  const swaps = Array.from({ length: c.shuffles }, () => {
    const a = Math.floor(random() * c.cups)
    const choice = Math.floor(random() * (c.cups - 1))
    return { a, b: choice >= a ? choice + 1 : choice, up: random() < 0.5 }
  })
  return { ...state, stage: 'show-dot', gray, red: state.difficulty === 'pieman' ? other[Math.floor(random() * other.length)] : null,
    asked: state.difficulty === 'pieman' && random() < 0.5 ? 'red' : 'gray', positions: Array.from({ length: c.cups }, (_, i) => i),
    swaps, shuffle: 0, selected: null, won: false, deadline: now + 500 }
}
export function cupPosition(id: number, state: State) {
  const c = settings(state.wins + 1, state.difficulty)
  const slot = state.positions[id]
  if (state.stage !== 'shuffle') return { x: slot, y: 0 }
  const swap = state.swaps[state.shuffle]
  if (slot !== swap.a && slot !== swap.b) return { x: slot, y: 0 }
  const duration = swapDuration(swap, c)
  const fraction = Math.max(0, Math.min(1, 1 - (state.deadline - state.startedAt - state.elapsedMs) / duration))
  return swapPosition(slot, slot === swap.a ? swap.b : swap.a, slot === swap.a ? swap.up : !swap.up, fraction)
}
export function transition(state: State, action: Action): State {
  if (action.type === 'menu') return { ...initialState, difficulty: state.difficulty }
  if (action.type === 'difficulty') return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
  if (action.type === 'start') return state.phase !== 'active' ? board({ ...initialState, phase: 'active', difficulty: state.difficulty, startedAt: action.now }, action.now, action.random) : state
  if (state.phase !== 'active' || action.now < state.startedAt + state.elapsedMs) return state
  let next: State = { ...state, elapsedMs: action.now - state.startedAt }
  const c = settings(next.wins + 1, next.difficulty)
  while (next.phase === 'active' && next.stage !== 'choose' && action.now >= next.deadline) {
    if (next.stage === 'show-dot') {
      next = { ...next, stage: 'fade-in', deadline: next.deadline + 1000 }
      continue
    }
    if (next.stage === 'fade-out') {
      next = { ...next, stage: 'reveal', deadline: next.deadline + revealMs(next.wins + 1) }
      continue
    }
    if (next.stage === 'reveal') {
      if (!next.won) return { ...next, phase: 'final', elapsedMs: next.deadline - next.startedAt }
      if (next.wins + 1 === maximumWins[next.difficulty]) return { ...next, wins: next.wins + 1, phase: 'final', elapsedMs: next.deadline - next.startedAt }
      // Present the next board now; delayed frames cannot skip its memorization.
      return board({ ...next, wins: next.wins + 1 }, action.now, action.random)
    }
    if (next.stage === 'fade-in' || next.stage === 'rest') next = { ...next, stage: 'shuffle', deadline: next.deadline + swapDuration(next.swaps[next.shuffle], c) }
    else {
      const swap = next.swaps[next.shuffle]
      const positions = next.positions.map(p => p === swap.a ? swap.b : p === swap.b ? swap.a : p)
      const shuffle = next.shuffle + 1
      next = { ...next, positions, shuffle, stage: shuffle === c.shuffles ? 'choose' : 'rest', deadline: next.deadline + c.restMs }
    }
  }
  if (action.type !== 'input' || next.stage !== 'choose' || action.round !== next.wins || !Number.isInteger(action.id) || action.id < 0 || action.id >= c.cups) return next
  return { ...next, stage: 'fade-out', selected: action.id, won: action.id === (next.asked === 'gray' ? next.gray : next.red), deadline: action.now + 250 }
}
export function minimumElapsedMs(wins: number, mode: Difficulty, version = SCORING_VERSION, capped = false) {
  // Animation/rest tails converge; fades remain 1.25 seconds every round.
  let total = (wins + (capped ? 0 : 1)) * 1250
  if (version >= 3) total += (wins + (capped ? 0 : 1)) * 500
  for (let round = 1; round <= Math.min(wins + (capped ? 0 : 1), 400); round++) {
    const c = settings(round, mode)
    total += c.shuffles * c.adjacentMs + (c.shuffles - 1) * c.restMs
    if (version >= 2) total += revealMs(round)
  }
  return total
}
