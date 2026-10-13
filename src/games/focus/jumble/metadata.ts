import { categoryAppearance } from '../../categories.ts'
import type { GameMetadata } from '../../../types/game.ts'

export const metadata = {
  id: 'focus-jumble',
  name: 'Jumble',
  category: 'focus',
  icon: categoryAppearance.focus.icon,
  description: "Can you track the squares if they move randomly? You're either inhuman or lucky.",
  status: 'available',
  scoringVersion: 1,
  scoreHighlight: [75, 100, 175],
  scorePrecision: 0,
} as const satisfies GameMetadata
