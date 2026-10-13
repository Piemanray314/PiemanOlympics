import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

export const metadata = {
  id: 'memory-grid',
  name: 'Grid',
  category: 'memory',
  icon: categoryAppearance.memory.icon,
  description: 'Memorize and recall the squares that appear briefly on the screen. C\'mon, it\'s easy.',
  status: 'available',
  scoringVersion: 1,
  scoreHighlight: [96, 128, 192],
  scorePrecision: 0,
} as const satisfies GameMetadata
