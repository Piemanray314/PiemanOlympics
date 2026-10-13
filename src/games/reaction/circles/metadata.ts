import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

export const metadata = {
  id: 'reaction-circles',
  name: 'Circles',
  category: 'reaction',
  icon: categoryAppearance.reaction.icon,
  description: 'Click the red circle across five rounds. There are some white circles larping though.',
  status: 'available',
  scoringVersion: 2,
  scoreHighlight: [55, 65, 75],
  scorePrecision: 1,
} as const satisfies GameMetadata
