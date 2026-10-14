import { metadata } from './metadata.ts'
import type { Area, Point } from '../shared/geometry.ts'
import { landscape } from '../shared/geometry.ts'
import { emptyRun, roundScore } from '../shared/run.ts'
import type { Difficulty, RunState } from '../shared/run.ts'
import { clampDrag, motion } from '../shared/shotControl.ts'
import { ballRadius, positionsAt, simulate } from './physics.ts'
import type { Simulation } from './physics.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const descriptions = {
  normal: 'Hit both red balls with the white ball. Avoid hitting the orange with the white.',
  hard: 'Penalized for not hitting both reds. 3 lives.',
  pieman: '3 cushion! Hit 3 cushions before the 2nd red ball >:D',
}
export const config = { normal: { award: 3, soft: 48, cap: 60 }, hard: { award: 5, soft: 75, cap: 100 }, pieman: { award: 10, soft: 100, cap: 125 } }
export interface Shot { drag: Point; atMs: number }
export type Reason = 'orange' | 'miss' | 'lives' | 'cap'
export interface State extends RunState { area: Area; initialBalls: Point[]; balls: Point[]; stage: 'aim' | 'moving'; charge: Point | null; shots: Shot[]; wins: number; lives: number; shotAt: number; simulation: Simulation | null }
const defaultBalls = [{ x: 0.75, y: 0.5 }, { x: 0.25, y: 0.25 }, { x: 1.25, y: 0.75 }, { x: 1.25, y: 0.25 }]
export const initialState: State = { ...emptyRun, area: landscape, initialBalls: defaultBalls, balls: defaultBalls, stage: 'aim', charge: null, shots: [], wins: 0, lives: 3, shotAt: 0, simulation: null }
export function score(wins: number, difficulty: Difficulty) {
  const { award, soft, cap } = config[difficulty]
  const raw = wins * award
  return roundScore(Math.min(raw, soft) + Math.max(0, raw - soft) / 10, cap)
}
export function outcome(simulation: Pick<Simulation, 'reds' | 'orangeHit' | 'cushionsBeforeSecond'>, difficulty: Difficulty, lives: number, version: number = metadata.scoringVersion) {
  if (version === 1 && simulation.orangeHit) return { win: false, lives, reason: 'orange' as Reason }
  if (version === 1 && simulation.reds.length === 0) return { win: false, lives, reason: 'miss' as Reason }
  const lostLife = simulation.orangeHit || simulation.reds.length === 0 || simulation.reds.length === 1 && difficulty !== 'normal'
  const nextLives = lives - Number(lostLife)
  const win = !simulation.orangeHit && simulation.reds.length === 2 && (difficulty !== 'pieman' || simulation.cushionsBeforeSecond >= 3)
  return { win, lives: nextLives, reason: nextLives === 0 ? 'lives' as Reason : null }
}
export function spawnBalls(area: Area, random = Math.random): Point[] {
  const radius = ballRadius()
  const white = { x: area.width * (0.25 + random() / 2), y: area.height * (0.25 + random() / 2) }
  const balls = [white]
  for (let i = 1; i < 4; i++) {
    let chosen: Point | undefined
    for (let n = 0; n < 128; n++) {
      const p = { x: 0.125 + random() * (area.width - 0.25), y: 0.125 + random() * (area.height - 0.25) }
      if (balls.every(b => Math.hypot(p.x - b.x, p.y - b.y) >= 4 * radius)) { chosen = p; break }
    }
    chosen ??= [{ x: 0.125, y: 0.125 }, { x: area.width - 0.125, y: 0.125 }, { x: 0.125, y: area.height - 0.125 }, { x: area.width - 0.125, y: area.height - 0.125 }].find(p => balls.every(b => Math.hypot(p.x - b.x, p.y - b.y) >= 4 * radius))!
    balls.push(chosen)
  }
  return balls
}
export type Action = { type: 'menu' } | { type: 'difficulty'; difficulty: Difficulty } | { type: 'start'; now: number; area: Area } | { type: 'invalidate' } | { type: 'tick'; now: number } | { type: 'charge'; drag: Point } | { type: 'cancel' } | { type: 'shoot'; drag: Point; now: number }
export function transition(state: State, action: Action, random = Math.random): State {
  if (action.type === 'menu') return { ...initialState, difficulty: state.difficulty }
  if (action.type === 'difficulty') return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
  if (action.type === 'start') {
    const balls = spawnBalls(action.area, random)
    return { ...initialState, difficulty: state.difficulty, phase: 'active', startedAt: action.now, area: action.area, balls, initialBalls: balls }
  }
  if (state.phase !== 'active') return state
  if (action.type === 'invalidate') return { ...state, phase: 'invalid', charge: null, reason: 'The play area changed size.' }
  if (action.type === 'cancel') return { ...state, charge: null }
  if (state.stage === 'aim') {
    if (action.type === 'charge') return { ...state, charge: clampDrag(action.drag, state.area) }
    if (action.type !== 'shoot' || action.now < state.startedAt + state.elapsedMs) return state
    const drag = clampDrag(action.drag, state.area)
    if (Math.hypot(drag.x, drag.y) < 1e-9) return { ...state, charge: null }
    let simulation: Simulation
    try { simulation = simulate(state.balls, drag, state.area) } catch { return { ...state, phase: 'invalid', charge: null, reason: 'Ball contacts could not be resolved safely.' } }
    return { ...state, stage: 'moving', charge: null, simulation, shotAt: action.now, shots: [...state.shots, { drag, atMs: action.now - state.startedAt }], elapsedMs: action.now - state.startedAt }
  }
  if (action.type !== 'tick' || !state.simulation || action.now < state.startedAt + state.elapsedMs) return state
  const shotMs = action.now - state.shotAt
  if (shotMs < state.simulation.flightMs) return { ...state, elapsedMs: action.now - state.startedAt, balls: positionsAt(state.simulation, shotMs / 1000, motion(state.shots.at(-1)!.drag, state.area).deceleration) }
  const result = outcome(state.simulation, state.difficulty, state.lives)
  const wins = state.wins + Number(result.win)
  const reason = result.reason ?? (score(wins, state.difficulty) === config[state.difficulty].cap ? 'cap' : '')
  return { ...state, balls: state.simulation.end, elapsedMs: action.now - state.startedAt, wins, lives: result.lives, reason, stage: 'aim', simulation: null, phase: reason ? 'final' : 'active' }
}
