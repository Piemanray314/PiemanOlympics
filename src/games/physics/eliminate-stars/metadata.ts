import { categoryAppearance } from '../../categories.ts'
import type { GameMetadata } from '../../../types/game.ts'

export const metadata = {
  id: 'physics-eliminate-stars',
  name: 'Eliminate Stars',
  category: 'physics',
  icon: categoryAppearance.physics.icon,
  description: 'Knock every block off screen with as little ball cost as possible.',
  status: 'available',
  scoringVersion: 1,
  scorePrecision: 0,
  scoreHighlight: [70, 95, 125],
  replaySubmission: true,
} as const satisfies GameMetadata
