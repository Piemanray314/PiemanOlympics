import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

export const metadata = {
  id: 'memory-numbers',
  name: 'Numbers',
  category: 'memory',
  icon: categoryAppearance.memory.icon,
  description: 'Longer and longer numbers show up on screen. Can you recall them? Gulp.',
  status: 'available',
  scoringVersion: 1,
  scorePrecision: 0,
} as const satisfies GameMetadata
