import { metadata } from './metadata.ts'
import { materialSetup, scoringDifficulties } from '../shared/eliminateLogic.ts'
import type { Difficulty, Rectangle, Setup } from '../shared/eliminateLogic.ts'
export { initialState, transition } from '../shared/eliminateLogic.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const difficulties = scoringDifficulties({ normal: 45, hard: 65, pieman: 85 })
export const points = (difficulty: Difficulty, totalCost: number) => Math.max(0, difficulties[difficulty].maxPoints - totalCost)
// Each trio shifts inward one unit per floor; split decks taper until the closing cap.
const tiers = Array.from({ length: 7 }, (_, floor) => ({
  pillars: [38, 46, 54].map(x => x + floor),
  edges: floor === 6 ? [] : [30 + floor * 2, 46 + floor, 62],
}))
const blocks: Rectangle[] = tiers.flatMap((tier, floor) => {
  const base = 80 - floor * 8
  const pillars = tier.pillars.flatMap(x => [x, 150 - x]).map(x => ({ x, y: base - 3, width: 2, height: 6 }))
  const decks = tier.edges.slice(1).flatMap((right, i) => {
    const left = tier.edges[i]
    const x = (left + right) / 2
    return [x, 150 - x].map(x => ({ x, y: base - 7, width: right - left, height: 2 }))
  })
  if (floor === tiers.length - 1) decks.push(
    { x: 49, y: base - 7, width: 14, height: 2 },
    { x: 75, y: base - 7, width: 38, height: 2 },
    { x: 101, y: base - 7, width: 14, height: 2 },
  )
  return [...pillars, ...decks]
})
export const level: Setup['level'] = {
  id: 'arch-2',
  platforms: [{ x: 30, y: 82, width: 60, height: 4 }, { x: 120, y: 82, width: 60, height: 4 }],
  blocks,
}
export const createSetup = (difficulty: Difficulty = 'normal') => materialSetup(level, difficulty)
