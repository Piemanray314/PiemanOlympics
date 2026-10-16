import { categoryAppearance } from '../../categories.ts'
import type { GameMetadata } from '../../../types/game.ts'

export const metadata = {
  id: 'physics-eliminate-office-building',
  name: 'Eliminate - Office Building',
  category: 'physics',
  icon: categoryAppearance.physics.icon,
  description: 'Knock every block off screen with as little ball cost as possible.',
  status: 'available',
  scoringVersion: 1,
  scorePrecision: 0,
  scoreHighlight: [110, 155, 200],
  replaySubmission: true,
} as const satisfies GameMetadata
