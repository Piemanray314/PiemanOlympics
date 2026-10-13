import { clamp, isRgb888, linearToSrgb, oklabDistance, randomRgb, rgbToOklab, srgbToLinear } from '../shared/colors.ts'
import type { RGB } from '../shared/colors.ts'
import type { Difficulty } from '../shared/run.ts'

export const quantize = (rgb: RGB): RGB => rgb.map(c => Math.round(clamp(c, 0, 255))) as unknown as RGB
export function mixRgb(a: RGB, b: RGB, weight = 0.5): RGB {
  return a.map((c, i) => weight * c + (1 - weight) * b[i]) as unknown as RGB
}
export function mixLinear(a: RGB, b: RGB): RGB {
  return a.map((c, i) => 255 * linearToSrgb((srgbToLinear(c / 255) + srgbToLinear(b[i] / 255)) / 2)) as unknown as RGB
}
export function mixtures(a: RGB, b: RGB) {
  return [mixRgb(a, b), mixLinear(a, b), mixRgb(a, b, 0.7)].map(quantize)
}
export const sameRgb = (a: RGB, b: RGB) => a.every((c, i) => c === b[i])
export interface Puzzle { originals: RGB[]; colors: RGB[] }
export function validPuzzle(p: Puzzle, mode: Difficulty) {
  if (!p || !Array.isArray(p.originals) || !Array.isArray(p.colors) || !p.originals.every(isRgb888) || !p.colors.every(isRgb888)) return false
  if (mode === 'pieman') {
    if (p.originals.length !== 2 || p.colors.length !== 3 || oklabDistance(p.originals[0], p.originals[1]) < 0.2) return false
    return mixtures(p.originals[0], p.originals[1]).every((c, i) => sameRgb(c, p.colors[i])) && distinguishable(p.colors)
  }
  if (p.originals.length !== 1 || p.colors.length !== (mode === 'normal' ? 2 : 3)) return false
  return mode === 'normal' ? sameRgb(quantize(mixLinear(p.originals[0], p.colors[0])), p.colors[1])
    : mixLinear(p.originals[0], p.colors[0]).every((c, i) => Math.abs(c - mixLinear(p.colors[1], p.colors[2])[i]) < 1e-7)
}
// A small perceptual floor avoids visually redundant Pieman mixture clues.
function distinguishable(colors: RGB[]) {
  return colors.every((c, i) => colors.slice(i + 1).every(other => oklabDistance(c, other) >= 0.015))
}
function hardPuzzle(random: () => number): Puzzle {
  // Pick a realizable common mixture on RGB888's discrete channel lattice.
  // Each pair uses the two in-gamut endpoints in opposite order per channel.
  // Different channel assignments produce two different full-color pairs,
  // with exactly equal unrounded linear mixtures (not just rounded equality).
  const low = randomRgb(random)
  const high = randomRgb(random)
  const common = mixLinear(low, high)
  const mask = 1 + Math.floor(random() * 6)
  const options = [1, 2, 3, 4, 5, 6].filter(bits => bits !== mask && bits !== 7 - mask)
  const other = options[Math.floor(random() * options.length)]
  const pair = (bits: number) => {
    const a = low.map((c, i) => bits & (1 << i) ? c : high[i]) as unknown as RGB
    const b = high.map((c, i) => bits & (1 << i) ? c : low[i]) as unknown as RGB
    if (!mixLinear(a, b).every((c, i) => Math.abs(c - common[i]) < 1e-7)) throw new Error('Invalid common mixture')
    return [a, b]
  }
  const [a, b] = pair(mask)
  const [c, d] = pair(other)
  return { originals: [a], colors: [b, c, d] }
}
export function generatePuzzle(mode: Difficulty, random = Math.random): Puzzle {
  for (let i = 0; i < 256; i++) {
    const a = randomRgb(random)
    const b = randomRgb(random)
    const puzzle = mode === 'hard' ? hardPuzzle(random) : { originals: mode === 'pieman' ? [a, b] : [a], colors: mode === 'pieman' ? mixtures(a, b) : [b, quantize(mixLinear(a, b))] }
    if (validPuzzle(puzzle, mode) && (mode !== 'hard' || puzzle.colors.every(c => !sameRgb(c, puzzle.originals[0])))) return puzzle
  }
  // Deterministic, bounded fallback for degenerate injected RNGs.
  if (mode !== 'hard') {
    const a: RGB = [255, 0, 0]
    const b: RGB = [0, 255, 255]
    return { originals: mode === 'pieman' ? [a, b] : [a], colors: mode === 'pieman' ? mixtures(a, b) : [b, quantize(mixLinear(a, b))] }
  }
  let seed = 731
  const fallback = () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 2 ** 32 }
  for (let i = 0; i < 4096; i++) {
    const p = hardPuzzle(fallback)
    if (validPuzzle(p, mode) && p.colors.every(c => !sameRgb(c, p.originals[0]))) return p
  }
  throw new Error('Unable to construct a valid color puzzle')
}
const labDistance = (a: ReturnType<typeof rgbToOklab>, b: RGB) => Math.hypot(...rgbToOklab(b).map((c, i) => c - a[i]))
export function reconstructionError(p: Puzzle, guesses: RGB[], mode: Difficulty) {
  const labs = guesses.map(rgbToOklab)
  if (mode !== 'pieman') {
    const target = mode === 'normal' ? p.colors[1] : quantize(mixLinear(p.colors[1], p.colors[2]))
    if (sameRgb(quantize(mixLinear(guesses[0], p.colors[0])), target)) return 0
    // Enumerate RGB888 originals consistent with the information actually shown.
    const channels = target.map((t, i) => Array.from({ length: 256 }, (_, c) => c).filter(c => Math.round(255 * linearToSrgb((srgbToLinear(c / 255) + srgbToLinear(p.colors[0][i] / 255)) / 2)) === t))
    let best = Infinity
    for (const r of channels[0]) for (const g of channels[1]) for (const b of channels[2]) best = Math.min(best, labDistance(labs[0], [r, g, b]))
    return best
  }
  if (mixtures(guesses[0], guesses[1]).every((c, i) => sameRgb(c, p.colors[i]))) return 0
  const channels = [0, 1, 2].map(i => {
    const pairs: [number, number][] = []
    for (let a = 0; a <= 255; a++) {
      const center = 2 * p.colors[0][i] - a
      for (let b = Math.max(0, center - 1); b <= Math.min(255, center + 1); b++) {
        if (Math.round((a + b) / 2) === p.colors[0][i] && Math.round(0.7 * a + (1 - 0.7) * b) === p.colors[2][i]
          && Math.round(255 * linearToSrgb((srgbToLinear(a / 255) + srgbToLinear(b / 255)) / 2)) === p.colors[1][i]) pairs.push([a, b])
      }
    }
    return pairs
  })
  let best = Infinity
  for (const r of channels[0]) for (const g of channels[1]) for (const b of channels[2]) {
    const a: RGB = [r[0], g[0], b[0]]
    const other: RGB = [r[1], g[1], b[1]]
    if (oklabDistance(a, other) >= 0.2) best = Math.min(best, Math.hypot(labDistance(labs[0], a), labDistance(labs[1], other)) / Math.SQRT2)
  }
  return best
}
