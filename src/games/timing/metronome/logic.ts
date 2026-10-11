import { metadata } from './metadata.ts'
import { emptyState, meanAbsolute, tenth, type Difficulty, type TimingState } from '../shared/common.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const CLICK_COUNT = 20
export const maxPoints = { normal: 60, hard: 100, pieman: 150 }
export const descriptions = {
  normal: 'Internalize the rhythm, then tap to the beat for 20 beats.',
  hard: "Short warm-up and faster beat.",
  pieman: 'The metronome is out of battery !! Wait, battery on a metronome?? What type of sick joke...',
}
export interface State extends TimingState { startedAt: number; elapsedMs: number; bpm: number; clicks: number[]; lastError: number | null; pulseAt: number }
export const initialState: State = { ...emptyState, startedAt: 0, elapsedMs: 0, bpm: 100, clicks: [], lastError: null, pulseAt: -Infinity }
export type Action = { type: 'difficulty'; difficulty: Difficulty } | { type: 'prepare' | 'retry' }
  | { type: 'begin'; now: number; bpm: number } | { type: 'tick' | 'input'; now: number } | { type: 'interrupt' | 'menu' }
export function chooseBpm(difficulty: Difficulty, random = Math.random) {
  const low = difficulty === 'normal' ? 100 : 150
  return low + Math.min(50, Math.floor(Math.max(0, random()) * 51))
}
export function interval(bpm: number) { return 60000 / bpm }
export function warmupBeats(difficulty: Difficulty) { return difficulty === 'normal' ? 16 : 8 }
export function testStart(bpm: number, difficulty: Difficulty) { return interval(bpm) * warmupBeats(difficulty) }
export function intervalErrors(clicks: readonly number[], bpm: number) {
  return clicks.slice(1).map((click, i) => click - clicks[i] - interval(bpm))
}
export function averageError(clicks: readonly number[], bpm: number) { return meanAbsolute(intervalErrors(clicks, bpm)) }
export function score(clicks: readonly number[], bpm: number, difficulty: Difficulty, version = SCORING_VERSION) {
  const error = averageError(clicks, bpm)
  if (error === null) return 0
  if (version === 1) return tenth(Math.max(0, maxPoints[difficulty] - error / (difficulty === 'normal' ? 2 : 1)))
  const window = difficulty === 'normal' ? 50 : 40
  return tenth(maxPoints[difficulty] * Math.max(0, 1 - error / window) ** 2)
}
export function cue(elapsedMs: number, bpm: number, difficulty: Difficulty) {
  const beat = Math.max(0, Math.floor(elapsedMs / interval(bpm)))
  const warmup = warmupBeats(difficulty)
  if (beat >= warmup) return 'Stay on beat…'
  if (beat >= warmup - 4) return ['3', '2', '1', 'Go!'][beat - warmup + 4]
  return difficulty === 'normal' && beat < 8 ? 'Internalize the Rhythm…' : 'Get Ready…'
}
export function beatVolume(beat: number, difficulty: Difficulty) {
  return difficulty !== 'pieman' ? 0.4 : 0.4 * Math.max(0, Math.min(1, (12 - beat) / 8))
}
export function transition(state: State, action: Action): State {
  if (action.type === 'menu') return { ...initialState, difficulty: state.difficulty }
  if (action.type === 'difficulty') return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
  if (action.type === 'prepare' || action.type === 'retry') {
    if (action.type === 'retry' ? state.phase !== 'interrupted' : !['title', 'final'].includes(state.phase)) return state
    return { ...initialState, difficulty: state.difficulty, phase: 'preparing' }
  }
  if (action.type === 'interrupt') return ['preparing', 'warmup', 'active'].includes(state.phase) ? { ...state, phase: 'interrupted' } : state
  if (action.type === 'begin') return state.phase === 'preparing' ? { ...state, phase: 'warmup', startedAt: action.now, bpm: action.bpm } : state
  if (!['warmup', 'active'].includes(state.phase) || (action.type !== 'tick' && action.type !== 'input')) return state
  const elapsedMs = Math.max(state.elapsedMs, action.now - state.startedAt, 0)
  const phase = elapsedMs >= testStart(state.bpm, state.difficulty) ? 'active' : 'warmup'
  const next = { ...state, elapsedMs, phase } as State
  if (action.type !== 'input') return next
  if (phase === 'warmup') return { ...next, pulseAt: elapsedMs }
  const clicks = [...state.clicks, elapsedMs]
  const lastError = clicks.length > 1 ? clicks.at(-1)! - clicks.at(-2)! - interval(state.bpm) : null
  return { ...next, clicks, lastError, pulseAt: elapsedMs, phase: clicks.length === CLICK_COUNT ? 'final' : 'active' }
}
