import type { Difficulty } from './grid.ts'

export type Phase = 'title' | 'ready' | 'active' | 'final' | 'invalid'
export interface RunState {
  difficulty: Difficulty
  phase: Phase
  startedAt: number
  elapsedMs: number
}
export const emptyRun: RunState = { difficulty: 'normal', phase: 'title', startedAt: 0, elapsedMs: 0 }
export function tenth(value: number) { return Math.floor(Math.max(0, value) * 10 + 0.5) / 10 }
export function cappedScore(raw: number, cap: number, penalties = 0) { return tenth(Math.max(0, Math.min(cap, raw) - penalties)) }
export function runningScore(raw: number, cap: number, penalties = 0) { return Math.floor((Math.min(cap, raw) - penalties) * 10 + 0.5) / 10 }
export function elapsed(state: RunState, now: number, duration = Infinity) { return Math.min(duration, Math.max(state.elapsedMs, now - state.startedAt)) }
export function finishTimed<S extends RunState>(state: S, now: number, duration: number): S {
  if (state.phase !== 'active') return state
  const elapsedMs = elapsed(state, now, duration)
  return { ...state, elapsedMs, phase: elapsedMs >= duration ? 'final' : 'active' }
}
