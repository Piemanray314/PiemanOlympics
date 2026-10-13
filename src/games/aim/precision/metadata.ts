import { categoryAppearance } from '../../categories.ts'
import type { GameMetadata } from '../../../types/game.ts'

export const metadata = {
  id: 'aim-precision',
  name: 'Precision',
  category: 'aim',
  icon: categoryAppearance.aim.icon,
  description: 'Click the small circles as fast as possible! Might need to zoom in to even see them though :dizzy:',
  status: 'available',
  scoringVersion: 2,
  scoreHighlight: [50, 80, 120],
  scorePrecision: 1,
} as const satisfies GameMetadata
