// Constant reference curve; compute its monotone PCHIP derivatives once.
const anchors = [[100, 11], [130, 10], [140, 9], [150, 8], [165, 7], [180, 6], [200, 5], [230, 4], [270, 3], [330, 2], [420, 1], [600, 0]] as const
const widths = anchors.slice(1).map(([z], i) => z - anchors[i][0])
const secants = widths.map((h, i) => (anchors[i + 1][1] - anchors[i][1]) / h)

function endpoint(h0: number, h1: number, d0: number, d1: number): number {
  const slope = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1)
  if (Math.sign(slope) !== Math.sign(d0)) return 0
  if (Math.sign(d0) !== Math.sign(d1) && Math.abs(slope) > 3 * Math.abs(d0)) return 3 * d0
  return slope
}

const slopes = anchors.map((_, i) => {
  if (i === 0) return endpoint(widths[0], widths[1], secants[0], secants[1])
  if (i === anchors.length - 1) return endpoint(widths[i - 1], widths[i - 2], secants[i - 1], secants[i - 2])
  if (secants[i - 1] * secants[i] <= 0) return 0
  const w1 = 2 * widths[i] + widths[i - 1]
  const w2 = widths[i] + 2 * widths[i - 1]
  return (w1 + w2) / (w1 / secants[i - 1] + w2 / secants[i])
})

/** Unrounded base points. Difficulty bonuses and award rounding belong to games. */
export function reactionScore(x: number, t: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(t) || t <= 100) throw new Error('Expected finite x and finite t > 100')
  if (x <= 100) return 11
  const ratio = x / t
  if (ratio >= 3) {
    // Original x-coordinate decay length 5t. Ratios avoid overflow for finite inputs.
    // The next representable value above -5 preserves the strict bound after underflow.
    return Math.max(-5 + Number.EPSILON * 4, 5 * Math.expm1(-(ratio - 3) / 5))
  }
  const z = x <= t ? 100 + 100 * ((x - 100) / (t - 100)) : 200 * ratio
  let i = 0
  while (i < widths.length - 1 && z >= anchors[i + 1][0]) i++
  const h = widths[i]
  const u = (z - anchors[i][0]) / h
  const u2 = u * u
  const u3 = u2 * u
  return (2 * u3 - 3 * u2 + 1) * anchors[i][1]
    + (u3 - 2 * u2 + u) * h * slopes[i]
    + (-2 * u3 + 3 * u2) * anchors[i + 1][1]
    + (u3 - u2) * h * slopes[i + 1]
}

export function roundHalfAwayFromZero(value: number): number {
  if (!Number.isFinite(value)) throw new Error('Expected a finite value')
  const magnitude = Math.abs(value)
  const tolerance = Number.EPSILON * Math.max(1, magnitude) * 2
  return Math.sign(value) * Math.floor(magnitude + 0.5 + tolerance) || 0
}
