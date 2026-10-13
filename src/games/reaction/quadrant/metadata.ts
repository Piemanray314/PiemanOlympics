import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

export const metadata = {
  id: 'reaction-grid',
  name: 'Quadrant',
  category: 'reaction',
  icon: categoryAppearance.reaction.icon,
  description: 'Find and click the red quadrant across five rounds. Other colors try to swoon you, but your heart is true to red.',
  status: 'available',
  scoringVersion: 3,
  scoreHighlight: [55, 65, 75],
  scorePrecision: 1,
} as const satisfies GameMetadata
