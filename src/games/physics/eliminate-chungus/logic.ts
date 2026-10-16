import { metadata } from './metadata.ts'
import { materialSetup, scoringDifficulties } from '../shared/eliminateLogic.ts'
import type { Difficulty, Setup } from '../shared/eliminateLogic.ts'
export { initialState, transition } from '../shared/eliminateLogic.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const difficulties = scoringDifficulties({ normal: 20, hard: 35, pieman: 50 })
export const points = (difficulty: Difficulty, totalCost: number) => Math.max(0, difficulties[difficulty].maxPoints - totalCost)
export function createSetup(difficulty: Difficulty = 'normal'): Setup {
  const count = difficulty === 'normal' ? 5 : difficulty === 'hard' ? 3 : 1
  const width = 30 / count
  return materialSetup({
    id: 'chungus-2',
    platforms: [{ x: 75, y: 96, width: 90, height: 4 }],
    blocks: [
      ...Array.from({ length: count }, (_, i) => ({ x: 60 + width * (i + 0.5), y: 79, width, height: 30 })),
      ...Array.from({ length: 3 }, (_, i) => ({ x: 75, y: 63 - i * 2, width: 30, height: 2 })),
      ...[40, 101].flatMap(left => Array.from({ length: 9 }, (_, i) => ({ x: left + 1.5 + i % 3 * 3, y: 92.5 - Math.floor(i / 3) * 3, width: 3, height: 3 }))),
    ],
  }, difficulty)
}
