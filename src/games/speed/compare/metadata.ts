import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

export const metadata = {
  id: 'speed-compare',
  name: 'Compare',
  category: 'speed',
  icon: categoryAppearance.speed.icon,
  description: 'Click the largest number as fast as possible. Harder than you think, probably. Idk bro I\'m just a guy.',
  status: 'available',
  scoringVersion: 2,
  scoreHighlight: [50, 75, 100],
  scorePrecision: 1,
} as const satisfies GameMetadata
