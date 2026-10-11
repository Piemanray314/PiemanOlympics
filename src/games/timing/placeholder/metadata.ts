import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

// Library slot only, not an approved game design.
export const metadata = {
  id: 'rhythm-placeholder',
  name: 'Timing game',
  category: 'timing',
  icon: categoryAppearance.timing.icon,
  description: 'A future rhythm and timing minigame.',
  status: 'coming-soon',
} as const satisfies GameMetadata
