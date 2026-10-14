import type { Area, Point } from './geometry.ts'

export const BALL_RADIUS = 0.025
export function maxCharge(area: Area) { return Math.max(area.width, area.height) / 2 }
export function clampDrag(drag: Point, area: Area): Point {
  const length = Math.hypot(drag.x, drag.y)
  const scale = length > 0 ? Math.min(1, maxCharge(area) / length) : 0
  return { x: drag.x * scale, y: drag.y * scale }
}
export function motion(drag: Point, area: Area) {
  const span = Math.max(area.width, area.height) - 2 * BALL_RADIUS
  const speed = 4 * span * Math.hypot(drag.x, drag.y) / maxCharge(area)
  const deceleration = 2 * span
  return { speed, deceleration, flightMs: speed / deceleration * 1000 }
}
