import { metadata } from './metadata.ts'
import { materialSetup, scoringDifficulties } from '../shared/eliminateLogic.ts'
import type { Difficulty, Setup } from '../shared/eliminateLogic.ts'
export { initialState, transition } from '../shared/eliminateLogic.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const difficulties = scoringDifficulties({ normal: 25, hard: 45, pieman: 65 })
export const points = (difficulty: Difficulty, totalCost: number) => Math.max(0, difficulties[difficulty].maxPoints - totalCost)
export const level: Setup['level'] = {
  id: 'pillars-1',
  platforms: [22.5, 57.5, 92.5, 127.5].map(x => ({ x, y: 96, width: 15, height: 4 })),
  blocks: [22.5, 57.5, 92.5, 127.5].flatMap(x => Array.from({ length: 6 }, (_, floor) => {
    const base = 94 - floor * 8
    return [
      { x: x - 3.5, y: base - 3, width: 2, height: 6 },
      { x: x + 3.5, y: base - 3, width: 2, height: 6 },
      { x, y: base - 7, width: 9, height: 2 },
    ]
  }).flat()),
}
export const createSetup = (difficulty: Difficulty = 'normal') => materialSetup(level, difficulty)
