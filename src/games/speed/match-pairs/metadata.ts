import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

export const metadata = {
  id: 'speed-match-pairs',
  name: 'Match Pairs',
  category: 'speed',
  icon: categoryAppearance.speed.icon,
  description: 'Identify and match pairs of squares as fast as possible. It\'s basically 1-2 jumps on EZ.',
  status: 'available',
  scoringVersion: 2,
  scoreHighlight: [50, 75, 100],
  scorePrecision: 1,
} as const satisfies GameMetadata
