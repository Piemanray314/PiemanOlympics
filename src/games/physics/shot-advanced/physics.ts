import type { Area, Point } from '../shared/geometry.ts'
import { BALL_RADIUS, clampDrag, motion } from '../shared/shotControl.ts'
import { metadata } from './metadata.ts'

export const ballRadius = (version: number = metadata.scoringVersion) => BALL_RADIUS * (version === 1 ? 1 : 2)

// The cue ball's center follows this ray until its first contact, without ricochets.
export function guideEnd(balls: readonly Point[], charge: Point | null, area: Area): Point | null {
  if (!charge || Math.hypot(charge.x, charge.y) < 1e-9) return null
  const radius = ballRadius()
  const length = Math.hypot(charge.x, charge.y)
  const direction = { x: -charge.x / length, y: -charge.y / length }
  const white = balls[0]
  let distance = Infinity
  for (const axis of ['x', 'y'] as const) {
    if (Math.abs(direction[axis]) < 1e-12) continue
    const boundary = direction[axis] > 0 ? area[axis === 'x' ? 'width' : 'height'] - radius : radius
    distance = Math.min(distance, Math.max(0, (boundary - white[axis]) / direction[axis]))
  }
  for (const ball of balls.slice(1)) {
    const offset = { x: ball.x - white.x, y: ball.y - white.y }
    const along = offset.x * direction.x + offset.y * direction.y
    if (along <= 0) continue
    const across = offset.x * direction.y - offset.y * direction.x
    const discriminant = (2 * radius) ** 2 - across ** 2
    if (discriminant < 0) continue
    distance = Math.min(distance, Math.max(0, along - Math.sqrt(discriminant)))
  }
  return { x: white.x + direction.x * distance, y: white.y + direction.y * distance }
}

export interface Segment { at: number; duration: number; positions: Point[]; velocities: Point[] }
export interface Simulation { end: Point[]; reds: number[]; orangeHit: boolean; cushionsBeforeSecond: number; flightMs: number; segments: Segment[] }
const EPS = 1e-8
const clone = (points: readonly Point[]) => points.map(p => ({ ...p }))
const magnitude = (p: Point) => Math.hypot(p.x, p.y)
const polynomial = (coefficients: readonly number[], t: number): number => coefficients.reduceRight((sum, c) => sum * t + c, 0)

// Derivative roots partition a quartic into monotonic intervals. This locates
// contacts under constant deceleration without sampling past a small ball.
function roots(coefficients: number[], end: number): number[] {
  while (coefficients.length > 1 && Math.abs(coefficients.at(-1)!) < 1e-14) coefficients.pop()
  if (coefficients.length === 1) return []
  if (coefficients.length === 2) {
    const t = -coefficients[0] / coefficients[1]
    return t >= 0 && t <= end ? [t] : []
  }
  const critical = roots(coefficients.slice(1).map((c, i) => c * (i + 1)), end)
  const boundaries = [0, ...critical, end]
  const found: number[] = []
  for (let i = 0; i < boundaries.length; i++) {
    const at = boundaries[i]
    if (Math.abs(polynomial(coefficients, at)) < 1e-12) found.push(at)
    if (i === 0) continue
    let left = boundaries[i - 1]
    let right = at
    let low = polynomial(coefficients, left)
    if (low * polynomial(coefficients, right) >= 0) continue
    for (let j = 0; j < 48; j++) {
      const middle = (left + right) / 2
      const value = polynomial(coefficients, middle)
      if (low * value <= 0) right = middle
      else { left = middle; low = value }
    }
    found.push((left + right) / 2)
  }
  return found.sort((a, b) => a - b)
}
function acceleration(velocity: Point, deceleration: number): Point {
  const speed = magnitude(velocity)
  return speed > EPS ? { x: -deceleration * velocity.x / speed, y: -deceleration * velocity.y / speed } : { x: 0, y: 0 }
}
export function advance(position: Point, velocity: Point, seconds: number, deceleration: number): Point {
  const speed = magnitude(velocity)
  if (speed <= EPS) return { ...position }
  const t = Math.min(seconds, speed / deceleration)
  const distance = speed * t - deceleration * t * t / 2
  return { x: position.x + velocity.x / speed * distance, y: position.y + velocity.y / speed * distance }
}
export function collide(a: Point, b: Point, va: Point, vb: Point): [Point, Point] {
  const distance = Math.hypot(b.x - a.x, b.y - a.y)
  const nx = (b.x - a.x) / distance
  const ny = (b.y - a.y) / distance
  const impulse = (va.x - vb.x) * nx + (va.y - vb.y) * ny
  if (impulse <= 0) return [{ ...va }, { ...vb }]
  return [{ x: va.x - impulse * nx, y: va.y - impulse * ny }, { x: vb.x + impulse * nx, y: vb.y + impulse * ny }]
}
function pairTime(a: Point, b: Point, va: Point, vb: Point, aa: Point, ab: Point, end: number, radius: number) {
  const p = { x: b.x - a.x, y: b.y - a.y }
  const v = { x: vb.x - va.x, y: vb.y - va.y }
  const h = { x: (ab.x - aa.x) / 2, y: (ab.y - aa.y) / 2 }
  const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y
  if (magnitude(p) <= 2 * radius + EPS && dot(p, v) < -EPS) return 0
  const coefficients = [dot(p, p) - (2 * radius) ** 2, 2 * dot(p, v), dot(v, v) + 2 * dot(p, h), 2 * dot(v, h), dot(h, h)]
  for (const t of roots(coefficients, end)) {
    if (t <= EPS) continue
    const relative = { x: p.x + v.x * t + h.x * t * t, y: p.y + v.y * t + h.y * t * t }
    const derivative = { x: v.x + 2 * h.x * t, y: v.y + 2 * h.y * t }
    if (dot(relative, derivative) <= EPS) return t
  }
  return Infinity
}
export function simulate(start: readonly Point[], rawDrag: Point, area: Area, version: number = metadata.scoringVersion): Simulation {
  const radius = ballRadius(version)
  const drag = clampDrag(rawDrag, area)
  const length = magnitude(drag)
  const { speed, deceleration } = motion(drag, area)
  let positions = clone(start)
  let velocities = start.map((_, i) => i === 0 && length > 0 ? { x: -drag.x / length * speed, y: -drag.y / length * speed } : { x: 0, y: 0 })
  let seconds = 0
  let cushions = 0
  let cushionsBeforeSecond = 0
  let orangeHit = false
  const reds: number[] = []
  const segments: Segment[] = []
  for (let iteration = 0; iteration < 1000; iteration++) {
    const speeds = velocities.map(magnitude)
    if (speeds.every(s => s <= EPS) || version === 1 && orangeHit) return { end: positions, reds, orangeHit, cushionsBeforeSecond, flightMs: seconds * 1000, segments }
    let duration = Math.min(...speeds.filter(s => s > EPS).map(s => s / deceleration))
    const accelerations = velocities.map(v => acceleration(v, deceleration))
    const wallEvents: { ball: number; axis: 'x' | 'y'; time: number }[] = []
    const ballEvents: { a: number; b: number; time: number }[] = []
    for (let i = 0; i < 4; i++) {
      if (speeds[i] <= EPS) continue
      for (const axis of ['x', 'y'] as const) {
        const velocity = velocities[i][axis]
        if (Math.abs(velocity) < EPS) continue
        const boundary = velocity > 0 ? (axis === 'x' ? area.width : area.height) - radius : radius
        const distance = Math.max(0, (boundary - positions[i][axis]) * speeds[i] / velocity)
        const discriminant = speeds[i] ** 2 - 2 * deceleration * distance
        if (discriminant < -EPS) continue
        const time = distance === 0 ? 0 : 2 * distance / (speeds[i] + Math.sqrt(Math.max(0, discriminant)))
        wallEvents.push({ ball: i, axis, time })
        duration = Math.min(duration, time)
      }
    }
    for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) {
      const time = pairTime(positions[a], positions[b], velocities[a], velocities[b], accelerations[a], accelerations[b], duration, radius)
      if (time !== Infinity) { ballEvents.push({ a, b, time }); duration = Math.min(duration, time) }
    }
    segments.push({ at: seconds, duration, positions: clone(positions), velocities: clone(velocities) })
    positions = positions.map((p, i) => advance(p, velocities[i], duration, deceleration))
    velocities = velocities.map((v, i) => {
      const scale = speeds[i] > EPS ? Math.max(0, speeds[i] - deceleration * duration) / speeds[i] : 0
      return { x: v.x * scale, y: v.y * scale }
    })
    seconds += duration
    for (const event of wallEvents.filter(e => Math.abs(e.time - duration) <= 1e-9)) {
      const limit = event.axis === 'x' ? area.width : area.height
      positions[event.ball][event.axis] = segments.at(-1)!.velocities[event.ball][event.axis] > 0 ? limit - radius : radius
      velocities[event.ball][event.axis] *= -1
      if (event.ball === 0) cushions++
    }
    for (const event of ballEvents.filter(e => Math.abs(e.time - duration) <= 1e-9)) {
      const { a, b } = event
      const [va, vb] = collide(positions[a], positions[b], velocities[a], velocities[b])
      velocities[a] = va
      velocities[b] = vb
      if (a === 0) {
        if (b === 3) orangeHit = true
        else if (!reds.includes(b)) { reds.push(b); if (reds.length === 2) cushionsBeforeSecond = cushions }
      }
    }
    positions = positions.map(p => ({ x: Math.max(radius, Math.min(area.width - radius, p.x)), y: Math.max(radius, Math.min(area.height - radius, p.y)) }))
  }
  throw new Error('Ball contacts could not be resolved safely.')
}
export function positionsAt(simulation: Simulation, seconds: number, deceleration: number) {
  const segment = simulation.segments.find(s => seconds >= s.at && seconds < s.at + s.duration)
  return segment ? segment.positions.map((p, i) => advance(p, segment.velocities[i], seconds - segment.at, deceleration)) : simulation.end
}
