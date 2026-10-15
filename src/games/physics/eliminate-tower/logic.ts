import { metadata } from './metadata.ts'
import { materialSetup, scoringDifficulties } from '../shared/eliminateLogic.ts'
import type { Difficulty, Setup } from '../shared/eliminateLogic.ts'
export { initialState, transition } from '../shared/eliminateLogic.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const difficulties = scoringDifficulties({ normal: 25, hard: 45, pieman: 65 })
export const points = (difficulty: Difficulty, totalCost: number) => Math.max(0, difficulties[difficulty].maxPoints - totalCost)
export const level: Setup['level'] = {
  id: 'tower-2',
  platforms: [{ x: 102, y: 86, width: 46, height: 4 }],
  blocks: Array.from({ length: 6 }, (_, floor) => {
    const base = 84 - floor * 8
    return [
      ...[87, 94, 102, 110, 117].map(x => ({ x, y: base - 3, width: 2, height: 6 })),
      ...Array.from({ length: 4 }, (_, i) => ({ x: 90 + i * 8, y: base - 7, width: 8, height: 2 })),
    ]
  }).flat(),
}
export const createSetup = (difficulty: Difficulty = 'normal') => materialSetup(level, difficulty)
