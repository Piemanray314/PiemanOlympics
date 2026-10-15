import type { Point } from './geometry.ts'

export function ShotCharge({ ball, charge }: { ball: Point; charge: Point | null }) {
  const length = charge ? Math.hypot(charge.x, charge.y) : 0
  if (!charge || length === 0) return null
  const angle = Math.atan2(charge.y, charge.x) * 180 / Math.PI
  return <g className="physics-charge" transform={`translate(${ball.x} ${ball.y}) rotate(${angle}) translate(${length} 0)`} aria-hidden="true"><path d="M 0 -0.04 V 0.04 M 0 0 H 0.065" /></g>
}
