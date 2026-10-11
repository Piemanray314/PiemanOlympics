import { categoryAppearance } from '../../categories.ts'
import type { GameMetadata } from '../../../types/game.ts'

export const metadata = {
  id: 'aim-range',
  name: 'Range',
  category: 'aim',
  icon: categoryAppearance.aim.icon,
  description: 'Hit the targets flying from side to side with limited attempts!',
  status: 'available',
  scoringVersion: 2,
  scorePrecision: 1,
} as const satisfies GameMetadata
