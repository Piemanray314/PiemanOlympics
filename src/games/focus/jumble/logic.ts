import { metadata } from './metadata.ts'
import { shuffled } from '../shared/run.ts'
import type { Difficulty, RunState } from '../shared/run.ts'
import { gridPosition } from '../../shared/grid.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const descriptions = {
  normal: 'Recall the locations of the blue squares after they moved.',
  hard: 'We need more !',
  pieman: "We don't have all day, you know.",
}
export const points = { normal: 3, hard: 4, pieman: 7 }
export const score = (cleared: number, mode: Difficulty) => cleared * points[mode]
export const sizeFor = (round: number) => round >= 20 ? 9 : round >= 16 ? 8 : round >= 12 ? 7 : round >= 8 ? 6 : round >= 5 ? 5 : 4
export const blueCount = (round: number, mode: Difficulty) => (mode === 'normal' ? 1 : 2) + [3, 5, 8, 12, 16, 20].filter(n => round >= n).length
export const recallDelay = (mode: Difficulty) => mode === 'pieman' ? 4000 : 3500
export interface Tile { id: number; from: number; to: number; blue: boolean }
export interface State extends RunState {
  stage: 'show' | 'move' | 'pause' | 'recall' | 'failure'
  cleared: number
  roundStarted: number
  size: number
  tiles: Tile[]
  selected: number[]
  wrong: number | null
  deadline: number
  secondMove: boolean
}
export const initialState: State = { phase: 'title', difficulty: 'normal', startedAt: 0, elapsedMs: 0, stage: 'show', cleared: 0, roundStarted: 0, size: 4, tiles: [], selected: [], wrong: null, deadline: 0, secondMove: false }
export type Action = { type: 'menu' } | { type: 'difficulty'; difficulty: Difficulty } | { type: 'start'; now: number; random?: () => number }
  | { type: 'tick'; now: number; random?: () => number } | { type: 'input'; now: number; id: number; round: number; random?: () => number }
const locations = (size: number, random = Math.random) => shuffled(Array.from({ length: size ** 2 }, (_, i) => i), random)
function board(state: State, now: number, random = Math.random): State {
  const size = sizeFor(state.cleared + 1)
  const from = locations(size, random)
  const to = locations(size, random)
  const count = Math.floor(size ** 2 / 3)
  return { ...state, size, stage: 'show', selected: [], wrong: null, secondMove: false, roundStarted: now, deadline: now + (state.difficulty === 'pieman' ? 1000 : 1500),
    tiles: Array.from({ length: count }, (_, id) => ({ id, from: from[id], to: to[id], blue: id < blueCount(state.cleared + 1, state.difficulty) })) }
}
export function tilePosition(tile: Tile, state: State) {
  const from = gridPosition(tile.from, state.size)
  const to = gridPosition(tile.to, state.size)
  if (state.stage === 'show') return from
  if (state.stage !== 'move') return to
  const duration = state.difficulty === 'pieman' ? 1000 : 2000
  const t = Math.max(0, Math.min(1, (state.startedAt + state.elapsedMs - (state.deadline - duration)) / duration))
  // Cubic Bezier (0.42, 0, 0.58, 1), solved for elapsed x.
  let low = 0
  let high = 1
  for (let i = 0; i < 18; i++) {
    const m = (low + high) / 2
    const x = 3 * (1 - m) ** 2 * m * 0.42 + 3 * (1 - m) * m ** 2 * 0.58 + m ** 3
    if (x < t) low = m
    else high = m
  }
  const u = (low + high) / 2
  const progress = state.difficulty === 'pieman' ? t : 3 * (1 - u) * u ** 2 + u ** 3
  return { x: from.x + (to.x - from.x) * progress, y: from.y + (to.y - from.y) * progress }
}
export function transition(state: State, action: Action): State {
  if (action.type === 'menu') return { ...initialState, difficulty: state.difficulty }
  if (action.type === 'difficulty') return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
  if (action.type === 'start') return state.phase !== 'active' ? board({ ...initialState, phase: 'active', difficulty: state.difficulty, startedAt: action.now }, action.now, action.random) : state
  if (state.phase !== 'active' || action.now < state.startedAt + state.elapsedMs) return state
  let next: State = { ...state, elapsedMs: action.now - state.startedAt }
  while (action.now >= next.deadline && next.phase === 'active' && next.stage !== 'recall') {
    if (next.stage === 'failure') next = { ...next, phase: 'final', elapsedMs: next.deadline - next.startedAt }
    else if (next.stage === 'show') next = { ...next, stage: 'move', deadline: next.deadline + (next.difficulty === 'pieman' ? 1000 : 2000) }
    else if (next.stage === 'move' && next.difficulty === 'pieman' && !next.secondMove) next = { ...next, stage: 'pause', deadline: next.deadline + 1000 }
    else if (next.stage === 'pause') {
      const to = locations(next.size, action.random)
      next = { ...next, stage: 'move', secondMove: true, deadline: next.deadline + 1000, tiles: next.tiles.map((tile, i) => ({ ...tile, from: tile.to, to: to[i] })) }
    } else next = { ...next, stage: 'recall' }
  }
  if (next.phase !== 'active' || next.stage !== 'recall' || action.type !== 'input' || action.round !== next.cleared || next.selected.includes(action.id)) return next
  const tile = next.tiles.find(t => t.id === action.id)
  if (!tile) return next
  if (!tile.blue) return { ...next, stage: 'failure', wrong: tile.id, deadline: action.now + 1000 }
  const selected = [...next.selected, tile.id]
  if (selected.length < blueCount(next.cleared + 1, next.difficulty)) return { ...next, selected }
  const completed = { ...next, selected, cleared: next.cleared + 1 }
  return completed.cleared === 25 ? { ...completed, phase: 'final' } : board(completed, action.now, action.random)
}
