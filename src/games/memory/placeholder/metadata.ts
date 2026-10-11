import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

// Library slot only, not an approved game design.
export const metadata = {
  id: 'memory-placeholder',
  name: 'Memory game',
  category: 'memory',
  icon: categoryAppearance.memory.icon,
  description: 'A future memory minigame.',
  status: 'coming-soon',
} as const satisfies GameMetadata
