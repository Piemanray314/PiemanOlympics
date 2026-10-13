import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

export const metadata = {
  id: 'color-replicate',
  name: 'Replicate',
  category: 'color',
  icon: categoryAppearance.color.icon,
  description: 'A color is shown on screen, and it must be replicated. Like mixing paints, but easier!',
  status: 'available',
  scoringVersion: 1,
  scoreHighlight: [75, 125, 175],
  scorePrecision: 1,
} as const satisfies GameMetadata
