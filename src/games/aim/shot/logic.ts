import { metadata } from './metadata.ts'
import { emptyRun, roundScore } from '../shared/run.ts'
import type { Difficulty, RunState } from '../shared/run.ts'
import { contains, landscape } from '../shared/geometry.ts'
import type { Area, Point } from '../shared/geometry.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const ROUNDS = 8
export const BALL_RADIUS = 0.025
export const GOAL_RADIUS = 0.01
export const descriptions = {
  normal: 'Aim the ball by clicking and dragging anywhere on the screen. Get as close to the goal as possible.',
  hard: 'Trickshot! Include a ricochet !!',
  pieman: 'Trickershotter! Hit exactly 3 ricochets !!',
}
export const awards = { normal: 10, hard: 12, pieman: 15 }
export type Wall = 'left' | 'right' | 'top' | 'bottom'
export interface Shot { start: Point; goal: Point; drag: Point; stop: Point; walls: Wall[]; flightMs: number }
export interface State extends RunState { area: Area; ball: Point; goal: Point; stage: 'aim' | 'moving'; charge: Point | null; shotAt: number; shots: Shot[]; moving: Shot | null }
export const initialState: State = { ...emptyRun, area: landscape, ball: { x: 0.75, y: 0.5 }, goal: { x: 0.125, y: 0.125 }, stage: 'aim', charge: null, shotAt: 0, shots: [], moving: null }
export function maxCharge(area: Area) { return Math.max(area.width, area.height) / 2 }
export function clampDrag(drag: Point, area: Area): Point {
  const length = Math.hypot(drag.x, drag.y)
  const scale = length > 0 ? Math.min(1, maxCharge(area) / length) : 0
  return { x: drag.x * scale, y: drag.y * scale }
}
export function spawnGoal(ball: Point, area: Area, random = Math.random): Point {
  const margin = Math.min(area.width, area.height) / 8
  for (let i = 0; i < 128; i++) {
    const goal = { x: margin + random() * (area.width - 2 * margin), y: margin + random() * (area.height - 2 * margin) }
    if (Math.hypot(goal.x - ball.x, goal.y - ball.y) >= Math.min(area.width, area.height) / 2) return goal
  }
  // Even a pathological RNG cannot hang gameplay.
  return [{ x: margin, y: margin }, { x: area.width - margin, y: margin }, { x: margin, y: area.height - margin }, { x: area.width - margin, y: area.height - margin }]
    .sort((a, b) => Math.hypot(b.x - ball.x, b.y - ball.y) - Math.hypot(a.x - ball.x, a.y - ball.y))[0]
}
export function motion(drag: Point, area: Area) {
  const span = Math.max(area.width, area.height) - 2 * BALL_RADIUS
  const speed = 4 * span * Math.hypot(drag.x, drag.y) / maxCharge(area)
  const deceleration = 2 * span
  return { speed, deceleration, flightMs: speed / deceleration * 1000 }
}
// Trace by distance, splitting exactly at each wall, independent of RAF cadence.
export function trace(start: Point, drag: Point, area: Area, elapsedMs = Infinity): { point: Point; walls: Wall[] } {
  const charge = clampDrag(drag, area)
  const length = Math.hypot(charge.x, charge.y)
  if (length === 0) return { point: { ...start }, walls: [] }
  const { speed, deceleration, flightMs } = motion(charge, area)
  const seconds = Math.max(0, Math.min(elapsedMs, flightMs)) / 1000
  let distance = speed * seconds - deceleration * seconds ** 2 / 2
  let dx = -charge.x / length
  let dy = -charge.y / length
  let x = start.x
  let y = start.y
  const walls: Wall[] = []
  while (distance > 1e-12) {
    const toX = dx === 0 ? Infinity : Math.max(0, ((dx > 0 ? area.width - BALL_RADIUS : BALL_RADIUS) - x) / dx)
    const toY = dy === 0 ? Infinity : Math.max(0, ((dy > 0 ? area.height - BALL_RADIUS : BALL_RADIUS) - y) / dy)
    const step = Math.min(distance, toX, toY)
    x += dx * step
    y += dy * step
    distance = Math.max(0, distance - step)
    if (toX <= step + 1e-12) { walls.push(dx > 0 ? 'right' : 'left'); dx = -dx }
    if (toY <= step + 1e-12) { walls.push(dy > 0 ? 'bottom' : 'top'); dy = -dy }
  }
  return { point: { x: Math.max(BALL_RADIUS, Math.min(area.width - BALL_RADIUS, x)), y: Math.max(BALL_RADIUS, Math.min(area.height - BALL_RADIUS, y)) }, walls }
}
export function shotPoints(shot: Shot, mode: Difficulty) {
  if (mode === 'hard' && shot.walls.length === 0 || mode === 'pieman' && (shot.walls.length !== 3 || new Set(shot.walls).size !== 3)) return 0
  const x = Math.hypot(shot.stop.x - shot.goal.x, shot.stop.y - shot.goal.y) / GOAL_RADIUS
  return awards[mode] * Math.max(0, 1 - x / 50) ** 2
}
export function score(shots: readonly Shot[], mode: Difficulty) { return roundScore(shots.reduce((sum, shot) => sum + shotPoints(shot, mode), 0), awards[mode] * ROUNDS) }
export type Action = { type: 'menu' } | { type: 'difficulty'; difficulty: Difficulty } | { type: 'start'; now: number; area: Area } | { type: 'invalidate' } | { type: 'tick'; now: number } | { type: 'charge'; drag: Point } | { type: 'cancel' } | { type: 'shoot'; drag: Point; now: number }
export function transition(state: State, action: Action, random = Math.random): State {
  if (action.type === 'menu') return { ...initialState, difficulty: state.difficulty }
  if (action.type === 'difficulty') return state.phase === 'title' ? { ...state, difficulty: action.difficulty } : state
  if (action.type === 'start') {
    const ball = { x: action.area.width * (0.25 + random() / 2), y: action.area.height * (0.25 + random() / 2) }
    return { ...initialState, difficulty: state.difficulty, phase: 'active', startedAt: action.now, area: action.area, ball, goal: spawnGoal(ball, action.area, random) }
  }
  if (state.phase !== 'active') return state
  if (action.type === 'invalidate') return { ...state, phase: 'invalid', charge: null, reason: 'The play area changed size.' }
  if (action.type === 'cancel') return { ...state, charge: null }
  if (state.stage === 'aim') {
    if (action.type === 'charge') return { ...state, charge: clampDrag(action.drag, state.area) }
    if (action.type !== 'shoot' || !contains(state.ball, state.area) || action.now < state.startedAt + state.elapsedMs) return state
    const drag = clampDrag(action.drag, state.area)
    if (Math.hypot(drag.x, drag.y) < 1e-9) return { ...state, charge: null }
    const end = trace(state.ball, drag, state.area)
    const moving: Shot = { start: state.ball, goal: state.goal, drag, stop: end.point, walls: end.walls, flightMs: motion(drag, state.area).flightMs }
    return { ...state, stage: 'moving', charge: null, moving, shotAt: action.now, elapsedMs: action.now - state.startedAt }
  }
  if (action.type !== 'tick' || !state.moving || action.now < state.startedAt + state.elapsedMs) return state
  const elapsedMs = action.now - state.startedAt
  const ball = trace(state.moving.start, state.moving.drag, state.area, action.now - state.shotAt).point
  if (action.now - state.shotAt < state.moving.flightMs) return { ...state, ball, elapsedMs }
  const shots = [...state.shots, state.moving]
  return { ...state, ball: state.moving.stop, shots, elapsedMs, moving: null, stage: 'aim', phase: shots.length === ROUNDS ? 'final' : 'active', goal: shots.length === ROUNDS ? state.goal : spawnGoal(state.moving.stop, state.area, random) }
}
