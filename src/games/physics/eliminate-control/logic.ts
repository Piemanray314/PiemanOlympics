import { metadata } from './metadata.ts'
import { materialSetup, scoringDifficulties } from '../shared/eliminateLogic.ts'
import type { Difficulty, Setup } from '../shared/eliminateLogic.ts'
export { initialState, transition } from '../shared/eliminateLogic.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const difficulties = scoringDifficulties({ normal: 20, hard: 30, pieman: 45 })
export const points = (difficulty: Difficulty, totalCost: number) => Math.max(0, difficulties[difficulty].maxPoints - totalCost)
export const level: Setup['level'] = {
  id: 'control-3',
  platforms: [
    { x: 125, y: 50, width: 40, height: 4 },
    { x: 141, y: 44, width: 8, height: 8 },
    { x: 35, y: 90, width: 60, height: 4 },
    // Double the cup's height and escape gaps while retaining four-unit walls.
    { x: 7, y: 64, width: 4, height: 32 },
    { x: 63, y: 64, width: 4, height: 32 },
  ],
  blocks: Array.from({ length: 40 }, (_, i) => ({ x: 107 + i % 5 * 4, y: 46 - Math.floor(i / 5) * 4, width: 4, height: 4 })),
}
export function createSetup(difficulty: Difficulty = 'normal') {
  const setup = materialSetup(level, difficulty)
  const shift = difficulty === 'hard' ? 5 : difficulty === 'pieman' ? 10 : 0
  for (const platform of setup.level.platforms.slice(2)) platform.x += shift
  return setup
}
