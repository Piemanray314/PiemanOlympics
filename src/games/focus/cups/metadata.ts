import { categoryAppearance } from '../../categories.ts'
import type { GameMetadata } from '../../../types/game.ts'

export const metadata = {
  id: 'focus-cups',
  name: 'Cups',
  category: 'focus',
  icon: categoryAppearance.focus.icon,
  description: 'Identify the cup the circle is hidden under. No sleight of hand, I promise !',
  status: 'available',
  scoringVersion: 4,
  scoreHighlight: [50, 80, 120],
  scorePrecision: 1,
} as const satisfies GameMetadata
