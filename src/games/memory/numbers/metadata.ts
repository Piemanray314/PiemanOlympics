import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

export const metadata = {
  id: 'memory-numbers',
  name: 'Numbers',
  category: 'memory',
  icon: categoryAppearance.memory.icon,
  description: 'Longer and longer numbers show up on screen. Can you recall them? Gulp.',
  status: 'available',
  scoreHighlight: [90, 120, 150],
  scoringVersion: 4,
  scorePrecision: 1,
} as const satisfies GameMetadata
