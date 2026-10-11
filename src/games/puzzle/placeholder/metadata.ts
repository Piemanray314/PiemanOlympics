import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

// Library slot only, not an approved game design.
export const metadata = {
  id: 'logic-placeholder',
  name: 'Logic game',
  category: 'puzzle',
  icon: categoryAppearance.puzzle.icon,
  description: 'A future logic and problem-solving minigame.',
  status: 'coming-soon',
} as const satisfies GameMetadata
