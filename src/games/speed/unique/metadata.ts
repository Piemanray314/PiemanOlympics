import type { GameMetadata } from '../../../types/game.ts'
import { categoryAppearance } from '../../categories.ts'

export const metadata = {
  id: 'speed-unique',
  name: 'Unique',
  category: 'speed',
  icon: categoryAppearance.speed.icon,
  description: 'Find the square that\'s different from the others. So lonely... poor guy.',
  status: 'available',
  scoringVersion: 2,
  scorePrecision: 1,
} as const satisfies GameMetadata
