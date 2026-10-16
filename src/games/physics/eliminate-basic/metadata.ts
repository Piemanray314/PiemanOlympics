import { categoryAppearance } from '../../categories.ts'
import type { GameMetadata } from '../../../types/game.ts'

export const metadata = {
  id: 'physics-eliminate-basic',
  name: 'Eliminate Basic',
  category: 'physics',
  icon: categoryAppearance.physics.icon,
  description: 'Knock every block off screen with as little ball cost as possible.',
  status: 'available',
  scoringVersion: 6,
  scorePrecision: 0,
  scoreHighlight: [75, 105, 135],
  replaySubmission: true,
} as const satisfies GameMetadata
