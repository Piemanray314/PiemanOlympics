import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

// Library slot only, not an approved game design.
export const metadata = {
  id: 'precision-placeholder',
  name: 'Precision game',
  category: 'aim',
  icon: categoryAppearance.aim.icon,
  description: 'A future mouse precision minigame.',
  status: 'coming-soon',
} as const satisfies GameMetadata
