import { metadata } from './metadata.ts'
import { materialSetup, scoringDifficulties } from '../shared/eliminateLogic.ts'
import type { Difficulty, Setup } from '../shared/eliminateLogic.ts'
export { initialState, transition } from '../shared/eliminateLogic.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const difficulties = scoringDifficulties({ normal: 50, hard: 75, pieman: 100 })
export const points = (difficulty: Difficulty, totalCost: number) => Math.max(0, difficulties[difficulty].maxPoints - totalCost)
export const level: Setup['level'] = {
  id: 'office-building-1',
  platforms: [{ x: 75, y: 94, width: 88, height: 4 }],
  blocks: Array.from({ length: 10 }, (_, floor) => {
    const base = 92 - floor * 8
    return [
      // Paired outside columns frame the windows; alternate interior supports.
      ...[36, 44, 65, ...(floor % 2 ? [75] : []), 85, 106, 114].map(x => ({ x, y: base - 3, width: 2, height: 6 })),
      ...[45, 65, 85, 105].map(x => ({ x, y: base - 7, width: 20, height: 2 })),
    ]
  }).flat(),
}
export const createSetup = (difficulty: Difficulty = 'normal') => materialSetup(level, difficulty)
