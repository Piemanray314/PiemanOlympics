import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

export const metadata = {
  id: 'reaction-simple',
  name: 'Simple',
  category: 'reaction',
  icon: categoryAppearance.reaction.icon,
  description: 'Test your reaction speed across five rounds. Click when the screen changes color. As simple as it gets :)',
  status: 'available',
  scoringVersion: 4,
  scoreHighlight: [55, 65, 75],
  scorePrecision: 1,
} as const satisfies GameMetadata
