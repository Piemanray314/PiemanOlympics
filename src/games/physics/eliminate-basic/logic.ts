import { metadata } from './metadata.ts'
import { materialSetup } from '../shared/eliminateLogic.ts'
import type { Difficulty, Setup } from '../shared/eliminateLogic.ts'
export * from '../shared/eliminateLogic.ts'

export const SCORING_VERSION: number = metadata.scoringVersion
export const difficulties = {
  normal: { name: 'Normal', material: 'green', density: 0.5, color: '#59b943', maxPoints: 75 },
  hard: { name: 'Hard', material: 'yellow', density: 0.75, color: '#e6bf35', maxPoints: 105 },
  pieman: { name: 'Pieman', material: 'red', density: 1, color: '#d94b4b', maxPoints: 135 },
} as const
export const points = (difficulty: Difficulty, totalCost: number) => Math.max(0, difficulties[difficulty].maxPoints - totalCost)
export const level: Setup['level'] = {
  id: 'bridge-stack-4',
  platforms: [{ x: 75, y: 75, width: 50, height: 4 }],
  blocks: [
    { x: 66, y: 69, width: 2, height: 8 },
    { x: 84, y: 69, width: 2, height: 8 },
    { x: 75, y: 64, width: 20, height: 2 },
    ...Array.from({ length: 20 }, (_, i) => ({ x: 69 + i % 4 * 4, y: 61 - Math.floor(i / 4) * 4, width: 4, height: 4 })),
  ],
}
export const createSetup = (difficulty: Difficulty = 'normal'): Setup => materialSetup(level, difficulty)
export const setup = createSetup()
