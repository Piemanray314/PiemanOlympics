import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

// Library slot only, not an approved game design.
export const metadata = {
  id: 'experimental-placeholder',
  name: 'Experimental game',
  category: 'random',
  icon: categoryAppearance.random.icon,
  description: 'A future experimental minigame.',
  status: 'coming-soon',
} as const satisfies GameMetadata
