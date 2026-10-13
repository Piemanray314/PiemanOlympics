import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

export const metadata = {
  id: 'color-mixing',
  name: 'Mixing',
  category: 'color',
  icon: categoryAppearance.color.icon,
  description: 'Mixing colors is complicated... This is deliberately difficult lol, even for artists O_o',
  status: 'available',
  scoringVersion: 1,
  scoreHighlight: [75, 125, 175],
  scorePrecision: 1,
} as const satisfies GameMetadata
