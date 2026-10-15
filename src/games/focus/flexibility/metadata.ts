import { categoryAppearance } from '../../categories.ts'
import type { GameMetadata } from '../../../types/game.ts'

export const metadata = {
  id: 'focus-flexibility',
  name: 'Flexibility',
  category: 'focus',
  icon: categoryAppearance.focus.icon,
  description: 'Read the word and not the color of it. Get bamboozled!',
  status: 'available',
  scoringVersion: 1,
  scorePrecision: 1,
  scoreHighlight: [50, 75, 120],
} as const satisfies GameMetadata
