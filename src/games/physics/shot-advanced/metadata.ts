import { categoryAppearance } from '../../categories.ts'
import type { GameMetadata } from '../../../types/game.ts'

export const metadata = {
  id: 'physics-shot-advanced',
  name: 'Shot Advanced',
  category: 'physics',
  icon: categoryAppearance.physics.icon,
  description: 'Can you shoot the ball beyond a simple target? Calculated. No spins though :(',
  status: 'available',
  scoringVersion: 2,
  scorePrecision: 1,
  scoreHighlight: [48, 75, 100],
} as const satisfies GameMetadata
