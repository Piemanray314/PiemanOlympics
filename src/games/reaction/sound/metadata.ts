import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

export const metadata = {
  id: 'reaction-sound',
  name: 'Sound',
  category: 'reaction',
  icon: categoryAppearance.reaction.icon,
  description: 'Listen and react to Pop across five rounds. Pop pop pop!',
  status: 'available',
  scoringVersion: 1,
  scoreHighlight: [55, 65, 75],
  scorePrecision: 1,
} as const satisfies GameMetadata
