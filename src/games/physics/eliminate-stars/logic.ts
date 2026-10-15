import { metadata } from './metadata.ts'
import { materialSetup, scoringDifficulties } from '../shared/eliminateLogic.ts'
import type { Difficulty, Setup } from '../shared/eliminateLogic.ts'
export { initialState, transition } from '../shared/eliminateLogic.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const difficulties = scoringDifficulties({ normal: 10, hard: 15, pieman: 25 })
export const points = (difficulty: Difficulty, totalCost: number) => Math.max(0, difficulties[difficulty].maxPoints - totalCost)
const centers = Array.from({ length: 20 }, (_, i) => ({ x: 25 + i % 5 * 25, y: 20 + Math.floor(i / 5) * 20 }))
export const level: Setup['level'] = {
  id: 'stars-2',
  platforms: centers.map(p => ({ x: p.x, y: p.y + 2.5, width: 2, height: 1 })),
  blocks: centers.map(p => ({ ...p, width: 4, height: 4 })),
}
export const createSetup = (difficulty: Difficulty = 'normal') => materialSetup({
  ...level,
  blocks: level.blocks.map(block => ({
    ...block,
    width: difficulty === 'normal' ? 4 : 2,
    height: difficulty === 'pieman' ? 2 : 4,
    y: block.y + (difficulty === 'pieman' ? 1 : 0),
  })),
}, difficulty)
