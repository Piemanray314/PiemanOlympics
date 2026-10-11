import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

// Library slot only, not an approved game design.
export const metadata = {
  id: 'typing-placeholder',
  name: 'Typing game',
  category: 'typing',
  icon: categoryAppearance.typing.icon,
  description: 'A future typing minigame.',
  status: 'coming-soon',
} as const satisfies GameMetadata
