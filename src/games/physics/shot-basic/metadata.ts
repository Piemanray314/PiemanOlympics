import { categoryAppearance } from '../../categories.ts'
import type { GameMetadata } from '../../../types/game.ts'

export const metadata = {
  id: 'aim-shot',
  name: 'Shot Basic',
  category: 'physics',
  icon: categoryAppearance.physics.icon,
  description: "Can you shoot the ball to the target? Just like you do in billiards (if you're good)",
  status: 'available',
  scoringVersion: 1,
  scorePrecision: 1,
  scoreHighlight: [80, 96, 120],
} as const satisfies GameMetadata
