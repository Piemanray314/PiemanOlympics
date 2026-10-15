import { categoryAppearance } from '../../categories.ts'
import type { GameMetadata } from '../../../types/game.ts'

export const metadata = {
  id: 'physics-eliminate-arch',
  name: 'Eliminate Arch',
  category: 'physics',
  icon: categoryAppearance.physics.icon,
  description: 'Knock every block off screen with as little ball cost as possible.',
  status: 'available',
  scoringVersion: 1,
  scorePrecision: 0,
  localOnly: true,
} as const satisfies GameMetadata
