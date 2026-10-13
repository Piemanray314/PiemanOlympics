import { categoryAppearance } from '../../categories.ts'
import type { GameMetadata } from '../../../types/game.ts'

export const metadata = {
  id: 'aim-tracking',
  name: 'Tracking',
  category: 'aim',
  icon: categoryAppearance.aim.icon,
  description: 'Track the circle as it moves around. Be warned, it\'s a slippery fella.',
  status: 'available',
  scoringVersion: 1,
  scoreHighlight: [45, 65, 85],
  scorePrecision: 1,
} as const satisfies GameMetadata
