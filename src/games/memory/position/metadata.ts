import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

export const metadata = {
  id: 'memory-position',
  name: 'Position',
  category: 'memory',
  icon: categoryAppearance.memory.icon,
  description: 'Memorize and recall the position of the dots on screen. Targets neutralized.',
  status: 'available',
  scoringVersion: 3,
  scoreHighlight: [50, 100, 150],
  scorePrecision: 1,
} as const satisfies GameMetadata
