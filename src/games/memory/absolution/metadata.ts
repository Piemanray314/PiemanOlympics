import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

export const metadata = {
  id: 'memory-absolution',
  name: 'Absolution',
  category: 'memory',
  icon: categoryAppearance.memory.icon,
  description: 'Memorize everything. Recall everything. This is some No Game No Life level nonsense.',
  status: 'available',
  scoringVersion: 3,
  scoreHighlight: [75, 125, 200],
  scorePrecision: 1,
} as const satisfies GameMetadata
